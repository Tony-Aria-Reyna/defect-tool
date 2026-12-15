// Admin areas: project settings, users, plans, room boundaries, import, Gemini settings.
import { S, can, SECTIONS, saveLocal, withDefaults, unitList, sevLabel, sevMatch, sevDefault } from './state.js';
import { DEFAULTS, ROLES, ROLE_HELP, APP } from './config.js';
import { $, esc, toast, modal, closeModal, busy, confirmBox, opts, uid, compressImage, dataUrlToBlob, natural, todayISO, loadScript, xlsxReader, centroid, pointInPoly, polyArea, loadImage, download, dayOf } from './util.js';
import { aiCall } from './ai.js';
import * as Nav from './nav.js';
import * as Faces from './faces.js';
import * as AF from './autofit.js';

let X = {};   // callbacks from app.js
export function init(ctx) { X = ctx; }
const lines = a => (a || []).join('\n');
const fromLines = s => String(s || '').split('\n').map(x => x.trim()).filter(Boolean);
const appUrl = () => location.origin + location.pathname;
// the personal link in an invitation: opening it and signing in with the invited address joins the project, no confirmation email needed
export const joinUrl = (pid, email, role, key) => `${appUrl()}?join=${encodeURIComponent(pid)}&r=${encodeURIComponent(role)}&k=${encodeURIComponent(key)}&e=${encodeURIComponent(email)}`;

/* ================================================================ project settings */
export function projectSettings(p) {
  const isNew = !p; p = withDefaults(p || {});
  modal(`<h2>${isNew ? 'New project' : 'Project settings'}</h2>
  <div class="grid">
    <label class="f full">Project name<input id="psName" value="${esc(p.name || '')}" placeholder="e.g. 81a Godley Road"></label>
    <label class="f full">Address<input id="psAddr" value="${esc(p.address || '')}"></label>
    <label class="f">Client<input id="psClient" value="${esc(p.client || '')}" placeholder="e.g. Haumaru Housing"></label>
    <label class="f">Client logo (for exports)<input type="file" id="psLogo" accept="image/*"></label>
    <div class="full" id="psLogoPrev">${p.clientLogo ? `<img src="${esc(p.clientLogo)}" style="max-height:40px">` : ''}</div>
    <label class="f">Contractor logo (for the contractor's register)<input type="file" id="psCLogo" accept="image/*"></label>
    <div id="psCLogoPrev">${p.contractorLogo ? `<img src="${esc(p.contractorLogo)}" style="max-height:40px">` : ''}</div>
    <label class="f full">Short description (helps the AI)<input id="psDesc" value="${esc(p.description || '')}" placeholder="e.g. 42 one-bedroom units for older people in two blocks"></label>
    <label class="f">Contract<input id="psContract" value="${esc(p.contract || '')}" placeholder="e.g. NZS 3916:2013"></label>
    <label class="f">Warranty deed form (submitted warranties are checked against this)<input id="psDeed" value="${esc(p.deedForm || '')}" placeholder="NZS 3916:2013 Schedule 13"></label>
    <label class="f full">Extra warranty and guarantee types (one per line; Schedule 13, 18 and 19, bonds and product warranties are built in)<textarea id="psGT" rows="3" placeholder="e.g. Producer statement PS3 with warranty&#10;Insurance certificate">${esc(p.guaranteeTypes || '')}</textarea></label>
    <label class="f full">Warranty rules for this project (read in full by the automatic warranty check)<textarea id="psDeedN" rows="5" placeholder="e.g. who signs for the Contractor, required periods by trade, subcontractors' registered names, accepted addresses">${esc(p.deedNotes || '')}</textarea></label>
    <label class="f">Main contractor<input id="psCon" value="${esc(p.contractor || '')}"></label>
    <label class="f">Engineer to the Contract<input id="psEng" value="${esc(p.engineer || '')}"></label>
    <label class="f">Building consent<input id="psBc" value="${esc(p.consent || '')}"></label>
    <label class="f">Units (e.g. 1-42, or G01, G02)<input id="psUnits" value="${esc(p.units || '')}"></label>
    <label class="f full chk"><span><input type="checkbox" id="psSF" ${p.siteFinder === true || (p.siteFinder == null && /new development/i.test(p.name || '')) ? 'checked' : ''}> Site finder: screen council and other sites for new developments (admins and editors only)</span></label>
    <label class="f">Defect ID prefix<input id="psPre" value="${esc(p.idPrefix || 'D')}" maxlength="4"></label>
  </div>
  <h3 class="sec">Lists (one per line)</h3>
  <div class="grid">
    <label class="f">Responsible parties<textarea id="psResp" rows="5">${esc(lines(p.responsible.map(r => r === 'Main contractor' && p.contractor ? p.contractor : r)))}</textarea></label>
    <label class="f">Sources<textarea id="psSrc" rows="5">${esc(lines(p.sources))}</textarea></label>
    <label class="f">Subcontractors (one per line; anyone working on an item can add to this by typing a new name)<textarea id="psSubs" rows="5">${esc(lines(p.subcontractors || []))}</textarea></label>
    <label class="f">Sources the contractor can close themselves (their own registers; one per line)<textarea id="psSelf" rows="2">${esc(lines(p.selfCloseSources || []))}</textarea></label>
    <div class="grid"><label class="f">Contractor's register: Job No.<input id="psJob" value="${esc(p.jobNo || '')}" placeholder="No. 0022"></label><label class="f">Contractor's register: Access line<input id="psAcc" value="${esc(p.registerAccess || '')}" placeholder="Names and phone numbers"></label></div>
    <label class="f">${esc(sevLabel(p))} list (one per line)<textarea id="psSev" rows="5">${esc(lines(p.severities))}</textarea></label>
    <label class="f">Name of that field (Severity, Category…)<input id="psSevL" value="${esc(sevLabel(p))}"></label>
    <label class="f">Default for new items<input id="psSevD" value="${esc(p.sevDefault || '')}" placeholder="first in the list"></label>
    <label class="f">Counted as serious (one per line; shown red, exported as high priority)<textarea id="psSevM" rows="2">${esc(lines(p.sevMajor || []))}</textarea></label>
    <label class="f">Types<textarea id="psTyp" rows="5">${esc(lines(p.types))}</textarea></label>
    <label class="f">Trades<textarea id="psTr" rows="5">${esc(lines(p.trades))}</textarea></label>
    <label class="f">Room names<textarea id="psRooms" rows="5">${esc(lines(p.rooms))}</textarea></label>
    <label class="f full">Project knowledge for the AI: the facts every answer must get right (parties and their exact legal names, contract and clauses, dates, consent numbers, products, site terms). Used for defects, comments and document reading.<textarea id="psAi" rows="14">${esc(p.aiContext || '')}</textarea></label>
  </div>
  <h3 class="sec">Typical defects (this project)</h3>
  <div class="grid"><label class="f full">One per line: Title | Description | Action | Trade | Type | Severity | Element | Room (only the title is required)<textarea id="psTyp" rows="6" placeholder="Paint touch-up required | Paint missing or marked | Touch up to match | Painting & decorating | Workmanship / rework | Minor defect | Wall | Bedroom">${esc((p.typicals || []).map(x => [x.t, x.d, x.a, x.tr, x.ty, x.s, x.el, x.r].map(v => String(v || '').replace(/\|/g, '/')).join(' | ').replace(/( \| )+$/, '')).join('\n'))}</textarea></label>
  <p class="note full">These appear under ⚡ Typical defects on every item in this project. The Resero library and built-in list are still there as well.</p></div>
  <h3 class="sec">PDF schedule</h3>
  <div class="grid">
    <label class="f">Title<input id="psPt" value="${esc(p.pdfTitle || 'Schedule of Defects and Omissions')}"></label>
    <label class="f">Subtitle<input id="psPs" value="${esc(p.pdfSub || 'Appendix to the Certificate of Practical Completion')}"></label>
    <label class="f full">Introduction paragraph (leave blank for the standard text)<textarea id="psPi" rows="3">${esc(p.pdfIntro || '')}</textarea></label>
  </div>
  ${!isNew && S.sup ? `<div class="opt"><input type="checkbox" id="psArch" ${p.archived ? 'checked' : ''}><label for="psArch">Archived (hidden from everyone except system administrators)</label></div>` : ''}
  <p class="note">Statuses are fixed: Open, In progress, Ready for review, Closed, Disputed.</p>
  <div class="act"><button id="psX">Cancel</button><button class="go" id="psOk">${isNew ? 'Create project' : 'Save'}</button></div>`, true);
  let logo = p.clientLogo || '';
  $('psLogo').onchange = async e => { const f = e.target.files[0]; if (!f) return; const c = await compressImage(f, 600, 0.9); logo = await pngIfTransparent(f, c.dataUrl); $('psLogoPrev').innerHTML = `<img src="${logo}" style="max-height:40px">`; };
  let clogo = p.contractorLogo || '';
  $('psCLogo').onchange = async e => { const f = e.target.files[0]; if (!f) return; const c = await compressImage(f, 600, 0.9); clogo = await pngIfTransparent(f, c.dataUrl); $('psCLogoPrev').innerHTML = `<img src="${clogo}" style="max-height:40px">`; };
  $('psX').onclick = closeModal;
  $('psOk').onclick = async () => {
    const name = $('psName').value.trim(); if (!name) return toast('Enter the project name');
    const data = { name, address: $('psAddr').value.trim(), client: $('psClient').value.trim(), clientLogo: logo, contractorLogo: clogo, description: $('psDesc').value.trim(), contract: $('psContract').value.trim(), deedForm: $('psDeed').value.trim(), deedNotes: $('psDeedN').value.trim(), guaranteeTypes: $('psGT').value.trim(), contractor: $('psCon').value.trim(), engineer: $('psEng').value.trim(), consent: $('psBc').value.trim(), units: $('psUnits').value.trim(), siteFinder: $('psSF').checked, idPrefix: ($('psPre').value.trim() || 'D').toUpperCase().replace(/[^A-Z]/g, '') || 'D',
      responsible: fromLines($('psResp').value), sources: fromLines($('psSrc').value), selfCloseSources: fromLines($('psSelf').value), jobNo: $('psJob').value.trim(), registerAccess: $('psAcc').value.trim(), subcontractors: fromLines($('psSubs').value), severities: fromLines($('psSev').value), sevLabel: ($('psSevL').value.trim() || 'Severity') === 'Severity' ? '' : $('psSevL').value.trim(), sevDefault: $('psSevD').value.trim(), sevMajor: fromLines($('psSevM').value), types: fromLines($('psTyp').value), trades: fromLines($('psTr').value), rooms: fromLines($('psRooms').value), aiContext: $('psAi').value.trim(), pdfTitle: $('psPt').value.trim(), pdfSub: $('psPs').value.trim(), pdfIntro: $('psPi').value.trim() };
    data.typicals = $('psTyp').value.split('\n').map(l => l.split('|').map(x => x.trim())).filter(c => c[0]).map(c => ({ t: c[0], d: c[1] || '', a: c[2] || '', tr: c[3] || '', ty: c[4] || '', s: c[5] || '', el: c[6] || '', r: c[7] || '' }));
    if ($('psArch')) data.archived = $('psArch').checked;
    const b = busy('Saving…');
    try {
      if (isNew) { const id = await S.store.createProject(data); b.done(); closeModal(); toast('Project created. Next: upload the plans.'); await X.openProject(id); plansDialog(); }
      else { await S.store.updateProject(S.project.id, data); b.done(); closeModal(); await X.reloadProject(); toast('Saved'); }
    } catch (e) { b.done(); toast('Could not save: ' + e.message, 6000); }
  };
}
async function pngIfTransparent(file, jpg) { if (!/png|svg|gif|webp/.test(file.type)) return jpg; const im = await new Promise(r => { const i = new Image(); i.onload = () => r(i); i.src = URL.createObjectURL(file); }); const s = Math.min(1, 600 / Math.max(im.width, im.height)); const c = document.createElement('canvas'); c.width = im.width * s; c.height = im.height * s; c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); return c.toDataURL('image/png'); }

/* ================================================================ users */
const domOf = e => String(e || '').toLowerCase().split('@')[1] || '';
const orgOf = (p, d) => { const o = (((p.access || {}).orgs) || {})[d] || {}; return { sections: o.sections || [], sources: o.sources || (p.orgScopes || {})[d] || [] }; };
function accTag(p, email, role) {
  if (!email || role === 'admin') return '';
  const per = ((((p.access || {}).people) || {})[String(email).toLowerCase()] || {}).sections || [], o = orgOf(p, domOf(email));
  const l = per.length ? per : o.sections, bits = [];
  if (l.length) bits.push(l.map(k => SECTIONS[k]).join(', ') + (per.length ? ' (set for this person)' : ''));
  const perSrc = ((((p.access || {}).people) || {})[String(email).toLowerCase()] || {}).sources || [], src = perSrc.length ? perSrc : o.sources;
  if (src.length && ['editor', 'viewer', 'client', 'inspector'].includes(role)) bits.push('items from ' + src.join(', ') + (perSrc.length ? ' (set for this person)' : ''));
  return bits.length ? `<br><span class="small" style="color:var(--teal)">🔒 ${esc(bits.join('; '))}</span>` : '';
}
const SEC_IC = { dash: '◫', defects: '⚑', assets: '▤', maint: '⟳', comp: '✓', docs: '🗀', contacts: '☎', guide: '📖' };
// Toggle list: every item on by default; switching one off greys it out. sel = saved list ([] means all on)
const togList = (items, sel, name) => `<div class="tgl">${items.map(([k, l, ic]) => { const on = !sel.length || sel.includes(k); return `<label class="tg ${on ? '' : 'off'}"><span class="ic">${ic || '•'}</span><span class="nm">${esc(l)}</span><input type="checkbox" name="${name}" value="${esc(k)}" ${on ? 'checked' : ''}><span class="sl"></span></label>`; }).join('')}</div>`;
const secBoxes = (sel, name) => togList(Object.entries(SECTIONS).map(([k, l]) => [k, l, SEC_IC[k]]), sel, name);
const wireTg = () => document.querySelectorAll('.tg input').forEach(x => x.onchange = () => x.closest('.tg').classList.toggle('off', !x.checked));
// All on is saved as [] (no limit); returns null if everything is off
const onList = name => { const all = [...document.querySelectorAll(`input[name="${name}"]`)], on = all.filter(x => x.checked).map(x => x.value); return !on.length ? null : on.length === all.length ? [] : on; };
const picked = name => [...document.querySelectorAll(`input[name="${name}"]:checked`)].map(x => x.value);
async function saveAccess(p, access, done) {
  try { await S.store.updateProject(p.id, { access, orgScopes: {} }); p.access = access; p.orgScopes = {}; S.project.access = access; S.project.orgScopes = {}; toast('Access saved. It applies the next time those people open the project.', 5000); done && done(); }
  catch (e) { toast('Could not save: ' + e.message, 6000); }
}
// Organisation level: one row per company (email domain) on the project
async function accessDialog(p, inv) {
  const doms = new Set([...Object.values(p.memberInfo || {}).map(i => domOf(i.email)), ...inv.map(i => domOf(i.email)), ...Object.keys(((p.access || {}).orgs) || {}), ...Object.keys(p.orgScopes || {})]);
  doms.delete(''); doms.delete(domOf(S.user.email));
  const rows = [...doms].sort().map((d, i) => { const o = orgOf(p, d); return `<div class="card acc" data-dom="${esc(d)}"><h3>${esc(d)}</h3>
    <div class="cols"><div><p class="lbl">Sections they can use</p>${secBoxes(o.sections, 'as' + i)}</div>
    ${(p.sources || []).length ? `<div><p class="lbl">Defect registers editors, inspectors, clients and viewers can see</p>${togList(p.sources.map(x => [x, x, '⚑']), o.sources, 'ar' + i)}</div>` : ''}</div></div>`; }).join('');
  modal(`<h2>Access by organisation</h2><p class="note">Everything is on by default. Switch off what a company should not see. Each company is recognised by the end of its email address, so new people from that company get the same access automatically. Admins are never limited, and the contractor role always sees every defect register.</p>
  ${rows || '<p class="empty">No other organisations on this project yet. Invite someone first.</p>'}
  <div class="act"><button id="acX">Back</button>${rows ? '<button class="go" id="acGo">Save</button>' : ''}</div>`, true);
  wireTg(); $('acX').onclick = () => usersDialog();
  if ($('acGo')) $('acGo').onclick = () => {
    const orgs = {}; let bad = '';
    document.querySelectorAll('[data-dom]').forEach((el, i) => { const sections = onList('as' + i), sources = document.querySelector(`[name="ar${i}"]`) ? onList('ar' + i) : [];
      if (!sections) bad = bad || el.dataset.dom + ' needs at least one section switched on'; else if (!sources) bad = bad || el.dataset.dom + ' needs at least one defect register switched on';
      else if (sections.length || sources.length) orgs[el.dataset.dom] = { sections, sources }; });
    if (bad) return toast(bad, 5000);
    saveAccess(p, { ...(p.access || {}), orgs }, usersDialog);
  };
}
// Person level: overrides the organisation's sections for one person
function personAccess(p, email) {
  email = String(email).toLowerCase(); const d = domOf(email), o = orgOf(p, d);
  const pp = (((p.access || {}).people) || {})[email] || {}, per = pp.sections || [], perSrc = pp.sources || [], own0 = per.length || perSrc.length;
  modal(`<h2>${esc(email)}</h2><p class="note">${o.sections.length ? `${esc(d)} can use: <b>${esc(o.sections.map(k => SECTIONS[k]).join(', '))}</b>.` : `${esc(d)} has no section limit.`}</p>
  <label style="display:block;margin:8px 0"><input type="radio" name="paM" value="org" ${own0 ? '' : 'checked'}> Same as their organisation</label>
  <label style="display:block;margin:8px 0"><input type="radio" name="paM" value="own" ${own0 ? 'checked' : ''}> Set for this person:</label>
  <div id="paL" class="${own0 ? '' : 'dim'}"><p class="lbl">Sections</p>${secBoxes(per.length ? per : o.sections, 'ps')}
  ${(p.sources || []).length ? `<p class="lbl" style="margin-top:10px">Defect registers they can see and add to (editors, inspectors, clients and viewers)</p>${togList(p.sources.map(x => [x, x, '⚑']), perSrc.length ? perSrc : o.sources, 'pr')}<p class="note">For example, a village manager who only raises and follows up residents' issues.</p>` : ''}</div>
  <p class="note">Admins are never limited, whatever is set here.</p>
  <div class="act"><button id="paX">Back</button><button class="go" id="paGo">Save</button></div>`, true);
  wireTg(); document.querySelectorAll('[name="paM"]').forEach(r => r.onchange = () => $('paL').classList.toggle('dim', r.value === 'org' && r.checked));
  $('paX').onclick = () => usersDialog();
  $('paGo').onclick = () => {
    const own = document.querySelector('input[name="paM"]:checked').value === 'own', l = onList('ps'), r = document.querySelector('[name="pr"]') ? onList('pr') : [];
    if (own && !l) return toast('Switch on at least one section, or choose "Same as their organisation"');
    if (own && !r) return toast('Switch on at least one defect register, or choose "Same as their organisation"');
    const people = { ...(((p.access || {}).people) || {}) }; if (own && (l.length || r.length)) people[email] = { sections: l, sources: r }; else delete people[email];
    saveAccess(p, { ...(p.access || {}), people }, usersDialog);
  };
}
function hm(m) { return m < 60 ? m + ' min' : Math.floor(m / 60) + ' h ' + (m % 60) + ' min'; }
function actTxt(a) { if (!a) return ''; const d = n => { const x = new Date(); x.setDate(x.getDate() - n); return x.toLocaleDateString('en-CA'); }; const sum = n => { let t = 0; for (let i = 0; i < n; i++) t += a[d(i)] || 0; return t; }; const all = Object.values(a).reduce((x, y) => x + y, 0);
  return `<br><span class="muted small">⏱ Active today ${hm(sum(1))} · last 7 days ${hm(sum(7))} · last 30 days ${hm(sum(30))} · total ${hm(all)}</span>`; }
function lastSeenTxt(t) { if (!t) return 'Last active: not recorded yet'; const m = (Date.now() - Date.parse(t)) / 60000; const ago = m < 60 ? 'within the last hour' : m < 1440 ? Math.round(m / 60) + ' hours ago' : Math.round(m / 1440) === 1 ? 'yesterday' : Math.round(m / 1440) + ' days ago'; return 'Last active ' + ago + ' (' + new Date(t).toLocaleString('en-NZ', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) + ')'; }
export async function usersDialog() {
  const p = await S.store.getProject(S.project.id); const inv = await S.store.listInvites(p.id).catch(() => []);
  const info = p.memberInfo || {};
  const roleSel = (v, attr) => `<select ${attr}>${Object.entries(ROLES).map(([k, l]) => `<option value="${k}" ${k === v ? 'selected' : ''}>${l}</option>`).join('')}</select>`;
  modal(`<h2>Users and access</h2>
  <table class="t"><tr><th>Person</th><th>Role</th><th></th></tr>
  ${Object.entries(p.members || {}).map(([u, r]) => `<tr><td>${u !== S.user.uid && (info[u] || {}).email ? `<a href="#" data-pa="${esc(info[u].email)}" title="Set which sections this person can use">` : '<span>'}<b>${esc((info[u] || {}).name || '')}</b><br><span class="muted small">${esc((info[u] || {}).email || u)}</span>${u !== S.user.uid && (info[u] || {}).email ? '</a>' : '</span>'}${accTag(p, (info[u] || {}).email, r)}<br><span class="muted small">${lastSeenTxt((info[u] || {}).lastSeen)}</span>${actTxt((info[u] || {}).act)}</td><td>${roleSel(r, `data-u="${esc(u)}" ${u === S.user.uid ? 'disabled' : ''}`)}</td><td>${u === S.user.uid ? '<span class="muted small">you</span>' : `<button class="btn" data-rm="${esc(u)}">Remove</button>`}</td></tr>`).join('')}
  ${inv.map(i => `<tr><td><a href="#" data-pa="${esc(i.email)}" title="Set which sections this person can use">${esc(i.email)}</a>${accTag(p, i.email, i.role)}<br><span class="muted small">Invited ${esc(i.at ? dayOf(i.at) : '')}, not signed in yet</span></td><td>${roleSel(i.role, `data-ir="${esc(i.email)}"`)}</td><td><button class="btn" data-rs="${esc(i.email)}" data-rr="${esc(i.role)}" title="Send a fresh invitation with a personal link">Resend</button> <button class="btn" data-ci="${esc(i.email)}">Cancel</button></td></tr>`).join('')}
  </table>
  <h3 class="sec">Invite someone</h3>
  <div class="grid"><label class="f">Email address<input id="uEmail" type="email" placeholder="name@company.co.nz"></label><label class="f">Role${roleSel('editor', 'id="uRole"')}</label></div>
  <p class="note" id="uHelp"></p>
  <div class="act" style="justify-content:flex-start"><button class="go" id="uInv">Send invitation</button></div>
  <p class="note">The invitation has a personal link. They open it and sign in with Google, or create a password, <b>using this same email address</b>, and they are in. No confirmation email is needed. Invitations sent before 20 Nov 2026 have no link: press Resend.</p>
  <div class="act" style="justify-content:flex-start"><button id="uAcc">🔒 Access by organisation</button><span class="note" style="margin-left:8px">Choose which sections each company can use. Click a person's name to set them differently.</span></div>
  <details class="ext"><summary>Invitation not working? Add them by user ID</summary><p class="note">If someone has signed in and still sees "You have not been added to any projects yet", ask them to send you the user ID shown on that screen (copied, not retyped), paste it here and choose their role.</p><div class="grid"><label class="f">User ID<input id="uUid" placeholder="paste the user ID"></label><label class="f">Their email (for your records)<input id="uUidE" type="email"></label></div><div class="act" style="justify-content:flex-start"><button id="uUidGo">Add this person</button></div></details>
  <div class="act"><button id="uX">Close</button></div>`, true);
  $('uUidGo').onclick = async () => { const u = $('uUid').value.trim(); if (!/^[A-Za-z0-9]{20,40}$/.test(u)) return toast('That does not look like a user ID. Ask them to copy it from their screen.'); try { await S.store.setMember(p.id, u, $('uRole').value, { name: ($('uUidE').value.split('@')[0] || ''), email: $('uUidE').value.trim().toLowerCase() }); toast('Added as ' + ROLES[$('uRole').value] + '. Ask them to reload the app.', 6000); usersDialog(); } catch (e) { toast('Could not add: ' + e.message, 6000); } };
  const help = () => $('uHelp').textContent = ROLE_HELP[$('uRole').value]; $('uRole').onchange = help; help();
  $('uAcc').onclick = () => accessDialog(p, inv);
  document.querySelectorAll('[data-pa]').forEach(x => x.onclick = () => personAccess(p, x.dataset.pa));
  $('uX').onclick = closeModal;
  document.querySelectorAll('[data-u]').forEach(s => s.onchange = async () => { try { await S.store.setMember(p.id, s.dataset.u, s.value); toast('Role updated'); } catch (e) { toast(e.message); } });
  document.querySelectorAll('[data-rm]').forEach(b => b.onclick = async () => { if (await confirmBox('Remove this person from the project?', 'Remove')) { await S.store.setMember(p.id, b.dataset.rm, null); usersDialog(); } });
  document.querySelectorAll('[data-ir]').forEach(s => s.onchange = async () => { try { await S.store.invite(p.id, s.dataset.ir, s.value, p.name); toast('Invitation changed to ' + ROLES[s.value]); } catch (e) { toast('Could not change: ' + e.message, 5000); usersDialog(); } });
  document.querySelectorAll('[data-ci]').forEach(b => b.onclick = async () => { await S.store.cancelInvite(p.id, b.dataset.ci); usersDialog(); });
  const sendDlg = async (e, r) => {
    let key; try { key = await S.store.invite(p.id, e, r, p.name); } catch (x) { return toast('Could not invite: ' + x.message, 5000); }
    const link = joinUrl(p.id, e, r, key);
    const msg = `Hi,\n\nYou have been given ${ROLES[r]} access to ${p.name} on ${APP.name}. ${ROLE_HELP[r] || ''}\n\nOpen your personal link below, then sign in with Google or choose "First time? Create a password", using this email address (${e}). You are added straight away.\n\n${link}\n\nAfter that, the app is at ${appUrl()}. On a phone you can add it to your home screen.\n\nRegards,\n${S.user.name}\n${APP.company}`;
    modal(`<h2>Invitation saved</h2><p>${esc(e)} is invited as <b>${esc(ROLES[r])}</b>. Send them this message (Outlook or text):</p><textarea class="codebox" style="width:100%;min-height:180px">${esc(msg)}</textarea>
      <div class="act"><button id="cpy">Copy message</button><a class="btn" href="mailto:${encodeURIComponent(e)}?subject=${encodeURIComponent('Your access to ' + p.name + ' on ' + APP.name)}&body=${encodeURIComponent(msg)}">Open in email</a><button class="go" id="ivSend">Send it from ${esc(APP.name)}</button><button id="bk">Back to users</button></div>`);
    $('cpy').onclick = () => { navigator.clipboard.writeText(msg).then(() => toast('Copied')); }; $('bk').onclick = usersDialog;
    $('ivSend').onclick = async () => { const bb = busy('Sending…'); try { await (await import('./digest.js')).sendInvite(e, r, p.name, link); bb.done(); toast('Invitation sent to ' + e, 5000); usersDialog(); } catch (x) { bb.done(); toast(/needs updating/.test(x.message) ? 'The helper needs its update before it can send email. Use Open in email for now.' : x.message, 8000); } };
  };
  $('uInv').onclick = () => { const e = $('uEmail').value.trim().toLowerCase(), r = $('uRole').value; if (!/^\S+@\S+\.\S+$/.test(e)) return toast('Enter a valid email address'); sendDlg(e, r); };
  document.querySelectorAll('[data-rs]').forEach(b => b.onclick = () => sendDlg(b.dataset.rs, b.dataset.rr));
}

/* ================================================================ plans */
export const planGroup = p => p.kind === 'elevation' ? 'elev' : (p.group || (/site|landscape|locality|survey/i.test(p.name || '') ? 'site' : 'floor'));
export async function plansDialog() {
  const pid = S.project.id;
  const SECT = [['floor', 'Floor plans', 'The sheets people pin defects on: one per building per floor. Add ceiling, framing, wall or services sheets to a floor plan as layers.'], ['site', 'Site and landscape', 'Site plan, landscape and external works sheets.'], ['elev', 'Elevations', 'Each elevation sheet is linked to the floor plans behind it, so a pin on the elevation also lands on the floor plan. One sheet can cover several buildings.']];
  const by = { floor: [], site: [], elev: [] }; S.plans.forEach(p => by[planGroup(p)].push(p));
  const fld = (p, k, label, ph) => `<label class="pf pf-${k}"><span>${label}</span><input data-k="${k}" value="${esc(p[k] || '')}" placeholder="${ph || ''}"></label>`;
  const card = async (p, g, i, n) => {
    const layers = X.planViews(p).filter(v => v.key !== 'floor');
    const linked = p.kind === 'elevation' ? [...new Set(((p.links && p.links.length) ? p.links : (p.link ? [p.link] : [])).map(l => (S.plans.find(q => q.id === l.planId) || {}).name).filter(Boolean))] : [];
    const nl = ((p.links && p.links.length) || 0);
    return `<div class="planrow" data-id="${esc(p.id)}" data-g="${g}">
      <div class="pmove"><span class="phandle" draggable="true" title="Drag to reorder">⠿</span><button class="pmv" data-mv="-1" ${i ? '' : 'disabled'} title="Move up">▲</button><button class="pmv" data-mv="1" ${i < n - 1 ? '' : 'disabled'} title="Move down">▼</button></div>
      <img src="${esc(await S.store.resolveUrl(p.img))}" alt="" data-open="${esc(p.id)}" data-vk="floor" title="Open this sheet">
      <div class="pmain">
        <div class="pi">${fld(p, 'name', 'Name')}${fld(p, 'code', 'Drawing no. / rev')}${g === 'elev' ? '' : fld(p, 'block', 'Block / building') + fld(p, 'level', 'Level')}<label class="pf pf-type"><span>Type</span><select data-type><option value="floor" ${g === 'floor' ? 'selected' : ''}>Floor plan</option><option value="site" ${g === 'site' ? 'selected' : ''}>Site / landscape</option><option value="elev" ${g === 'elev' ? 'selected' : ''}>Elevation</option></select></label></div>
        ${g === 'elev' ? `<div class="pline"><span class="plabel">Linked to</span>${linked.length ? linked.map(n => `<span class="chip">${esc(n)}</span>`).join('') + `<span class="muted small">${nl} face${nl === 1 ? '' : 's'}</span>` : '<span class="chip warn">Not linked yet</span>'}<span class="pgrow"></span>${nl ? `<button class="btn small" data-faces="${esc(p.id)}">Show faces</button>` : ''}<button class="btn small" data-elev="${esc(p.id)}">${nl ? 'Link another face / re-link' : 'Link to floor plans…'}</button></div>`
        : `<div class="pline"><span class="plabel">Layers</span><button class="chip base" data-open="${esc(p.id)}" data-vk="floor" title="Open this sheet">Floor</button>${layers.map(v => `<span class="chip"><button class="copen" data-open="${esc(p.id)}" data-vk="${esc(v.key)}" title="Open this layer on the plan">↗</button><input class="vname" data-vren="${esc(p.id)}|${esc(v.key)}" value="${esc(v.name)}" size="${Math.max(6, Math.min(22, v.name.length + 1))}" title="Rename this layer"><button data-rcpx="${esc(p.id)}" data-vk="${esc(v.key)}" title="Remove this layer">✕</button></span>`).join('')}<label class="chip add" title="Ceiling, framing, wall, cladding, roof or services sheet drawn to the same extent as this plan. You can also drop the PDF onto this row.">+ Add layer<input type="file" data-rcp="${esc(p.id)}" accept="application/pdf,image/*" hidden></label><span class="pgrow"></span><span class="muted small">${(p.zones || []).length} boundaries</span></div>`}
      </div>
      <button class="pdel" data-del="${esc(p.id)}" title="Delete this sheet">🗑</button></div>`; };
  const sections = await Promise.all(SECT.map(async ([g, title, note]) => `<div class="psect" data-sect="${g}"><h3>${title} <span class="muted small">${by[g].length}</span></h3><p class="note">${note}</p><div class="psheets" data-list="${g}">${(await Promise.all(by[g].map((p, i) => card(p, g, i, by[g].length)))).join('') || `<p class="muted small pempty">None yet. Upload ${g === 'elev' ? 'the elevation PDFs' : 'a PDF'} below${g === 'elev' ? '; they are recognised and linked automatically' : ''}.</p>`}</div></div>`));
  modal(`<h2>Plans</h2><p class="note">Drag ⠿ (or use ▲ ▼) to put sheets in the order you want them across the top of the plan view. Changes to names, block and level are saved with Save changes.</p>
  ${sections.join('')}
  <div class="act" style="justify-content:flex-start;flex-wrap:wrap"><label class="btn go" style="cursor:pointer">⬆ Upload plans<input type="file" id="plUp" accept="application/pdf,image/*" multiple hidden></label> <button class="btn" id="plExp" title="Download every boundary on every plan as one file, to send for finishing off or to keep as a backup">⬇ Export boundaries</button> <button class="btn" id="plSort" title="Floor plans by building then level, then site sheets, then elevations">Sort automatically</button> <button class="btn" id="plAuto" title="Read the titles, grid bubbles and level markers on every elevation sheet and link each face to the right floor plan">Link elevations automatically</button></div>
  <div class="act"><button id="plX">Close</button><button class="go" id="plSave">Save changes</button></div>`, true);
  // --- field edits are written before any action that redraws the list
  const collect = async () => { for (const r of document.querySelectorAll('.planrow')) { const p = S.plans.find(x => x.id === r.dataset.id); if (!p) continue; let ch = false; r.querySelectorAll('[data-k]').forEach(i => { const v = i.value.trim(); if ((p[i.dataset.k] || '') !== v) { p[i.dataset.k] = v; ch = true; } });
    r.querySelectorAll('[data-vren]').forEach(i => { const key = i.dataset.vren.split('|')[1], v = i.value.trim(); if (!v) return; let views = (p.views || []).slice();
      if (!views.some(x => x.key === key)) { const legacy = X.planViews(p).find(x => x.key === key); if (legacy) views.push({ key: legacy.key, name: legacy.name, surface: legacy.surface, img: legacy.img, path: legacy.path, fit: legacy.fit || null }); }
      views = views.map(x => x.key === key && x.name !== v ? (ch = true, { ...x, name: v }) : x); if (ch) { p.views = views; if (key === 'ceiling') { delete p.rcpImg; delete p.rcpPath; } } });
    if (ch) await S.store.savePlan(pid, p); } };
  const applyOrder = async ids => { let k = 0; for (const id of ids) { const p = S.plans.find(x => x.id === id); if (p && p.order !== k) { p.order = k; await S.store.savePlan(pid, p); } k++; } await X.reloadProject(); plansDialog(); };
  const shown = () => [...document.querySelectorAll('.planrow')].map(r => r.dataset.id);
  document.querySelectorAll('.pmv').forEach(b => b.onclick = async () => { await collect(); const row = b.closest('.planrow'), list = [...row.parentNode.querySelectorAll('.planrow')], i = list.indexOf(row), j = i + +b.dataset.mv; if (j < 0 || j >= list.length) return; if (+b.dataset.mv < 0) row.parentNode.insertBefore(row, list[j]); else row.parentNode.insertBefore(list[j], row); await applyOrder(shown()); });
  let dragRow = null;
  document.querySelectorAll('.phandle').forEach(h => { h.ondragstart = e => { dragRow = h.closest('.planrow'); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', dragRow.dataset.id); try { e.dataTransfer.setDragImage(dragRow, 20, 20); } catch (x) {} dragRow.classList.add('dragging'); }; h.ondragend = () => { if (dragRow) dragRow.classList.remove('dragging'); document.querySelectorAll('.planrow.over').forEach(r => r.classList.remove('over')); dragRow = null; }; });
  document.querySelectorAll('.planrow').forEach(r => {
    r.ondragover = e => { const files = [...(e.dataTransfer.types || [])].includes('Files'); if (files ? r.dataset.g === 'elev' : (!dragRow || dragRow === r || dragRow.dataset.g !== r.dataset.g)) return; e.preventDefault(); e.stopPropagation(); r.classList.add('over'); };
    r.ondragleave = () => r.classList.remove('over');
    r.ondrop = async e => { r.classList.remove('over'); const files = [...(e.dataTransfer.files || [])];
      if (files.length) { if (r.dataset.g === 'elev') return; e.preventDefault(); e.stopPropagation(); document.getElementById('dropov') && document.getElementById('dropov').classList.remove('show'); await collect(); attachView(S.plans.find(x => x.id === r.dataset.id), files[0]); return; }
      if (!dragRow || dragRow === r || dragRow.dataset.g !== r.dataset.g) return; e.preventDefault(); await collect(); const after = e.clientY > r.getBoundingClientRect().top + r.offsetHeight / 2; r.parentNode.insertBefore(dragRow, after ? r.nextSibling : r); await applyOrder(shown()); }; });
  document.querySelectorAll('[data-open]').forEach(el => el.onclick = async e => { e.stopPropagation(); await collect(); closeModal(); S.view = S.view || {}; S.view[el.dataset.open] = el.dataset.vk || 'floor'; X.setTab('plan'); await X.showPlan(el.dataset.open); });
  document.querySelectorAll('.vname').forEach(i => { i.oninput = () => { i.size = Math.max(6, Math.min(22, i.value.length + 1)); }; i.onclick = e => e.stopPropagation(); });
  $('plExp').onclick = async () => { await collect();
    const out = { app: 'Resero Site', type: 'zones-export', project: S.project.name, exported: new Date().toISOString(), version: 1,
      plans: S.plans.map(p => ({ id: p.id, name: p.name, code: p.code || '', block: p.block || '', level: p.level || '', kind: p.kind || 'floor', w: p.w, h: p.h, zones: (p.zones || []).map(z => ({ id: z.id, kind: z.kind, name: z.name || '', unit: z.unit || '', room: z.room || '', block: z.block || '', level: z.level || '', poly: z.poly })), links: p.links || undefined })) };
    download(new Blob([JSON.stringify(out)], { type: 'application/json' }), `${(S.project.name || 'project').replace(/[^\w -]+/g, '')} - boundaries export ${todayISO()}.json`);
    toast('Boundaries exported. Send that file back and the remaining units can be mapped for you.', 6000); };
  $('plSort').onclick = async () => { await collect(); const rank = p => ({ floor: 0, site: 1, elev: 2 }[planGroup(p)]); const ids = S.plans.slice().sort((a, b) => rank(a) - rank(b) || String(a.block || '').localeCompare(String(b.block || ''), undefined, { numeric: true }) || levelRank(a.level) - levelRank(b.level) || String(a.name).localeCompare(String(b.name), undefined, { numeric: true })).map(p => p.id); await applyOrder(ids); toast('Sorted: floor plans by building and level, then site sheets, then elevations'); };
  document.querySelectorAll('[data-type]').forEach(sel => sel.onchange = async () => { await collect(); const p = S.plans.find(x => x.id === sel.closest('.planrow').dataset.id), t = sel.value;
    if (t === 'elev') { if (p.kind !== 'elevation') { await S.store.savePlan(pid, { ...p, kind: 'elevation', links: p.links || [] }); await X.reloadProject(); const ep = S.plans.find(x => x.id === p.id); let r = { links: [] }; try { r = await autoLinkElevation(ep, { quiet: true }); } catch (e) {} await X.reloadProject(); toast(r.links.length ? `Marked as an elevation and linked to the floor plans (${r.links.length} faces)` : 'Marked as an elevation. It could not be linked automatically: use Link to floor plans…', 6000); } }
    else { const { kind, link, links, face, ...rest } = p; await S.store.savePlan(pid, { ...rest, group: t }); await X.reloadProject(); }
    plansDialog(); });
  $('plX').onclick = closeModal;
  $('plUp').onchange = async e => { const fs = [...e.target.files]; e.target.value = ''; await uploadPlans(fs); };
  document.querySelectorAll('[data-rcp]').forEach(i => i.onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; await collect(); attachView(S.plans.find(x => x.id === i.dataset.rcp), f); });
  function attachView(p, f) { if (!p || !f) return;
    const guess = /ceiling|rcp/i.test(f.name) ? 'ceiling' : /fram/i.test(f.name) ? 'framing' : /elev/i.test(f.name) ? 'elevation' : /wall/i.test(f.name) ? 'walls' : /clad|exterior|external/i.test(f.name) ? 'cladding' : /roof/i.test(f.name) ? 'roof' : /service|elec|plumb|mech/i.test(f.name) ? 'services' : 'ceiling';
    modal(`<h2>Add a layer to ${esc(p.name)}</h2><p>The sheet must cover the same extent as the floor plan so pins line up. Pins dropped while this view is showing are recorded with its surface.</p><label class="f">What is this sheet?<select id="avT">${X.VIEW_TYPES.map(t => `<option value="${t[0]}" ${t[0] === guess ? 'selected' : ''}>${esc(t[1])}</option>`).join('')}<option value="elevation" ${guess === 'elevation' ? 'selected' : ''}>Elevation (a different drawing: add it as its own plan and link it by face)</option></select></label><p class="note" id="avNote">${guess === 'elevation' ? 'An elevation is not the same extent as the floor plan, so it is added as a separate plan and linked by tapping the two ends of the face. Pins then land on both.' : 'Only for sheets that cover exactly the same extent as this floor plan (same frame, same scale).'}</p><label class="f">Shown as<input id="avN" value="${esc((X.VIEW_TYPES.find(t => t[0] === guess) || [])[1] || '').split(' (')[0].split(' /')[0]}"></label><div class="act"><button id="avX">Cancel</button><button class="go" id="avGo">Attach</button></div>`, false, { back: plansDialog });
    $('avX').onclick = () => { closeModal(); plansDialog(); }; $('avT').onchange = () => { const t = $('avT').value; $('avNote').textContent = t === 'elevation' ? 'An elevation is not the same extent as the floor plan, so it is added as a separate plan and linked by tapping the two ends of the face. Pins then land on both.' : 'Only for sheets that cover exactly the same extent as this floor plan (same frame, same scale).'; if (t !== 'elevation') $('avN').value = (X.VIEW_TYPES.find(x => x[0] === t) || [])[1].split(' (')[0].split(' /')[0]; };
    // if both sheets carry grid bubbles, work out how to scale and shift the view so its grids sit on the plan's grids
    const gridFit = Faces.gridFit;
    $('avGo').onclick = async () => { if ($('avT').value === 'elevation') { closeModal(); const before = new Set(S.plans.map(q => q.id)); await uploadPlans([f]); const np = S.plans.find(q => !before.has(q.id)); if (np) { closeModal(); linkElevation(np); } return; } const key = $('avT').value, name = $('avN').value.trim() || key, surface = (X.VIEW_TYPES.find(t => t[0] === key) || [])[2] || 'Floor'; closeModal(); const b = busy('Attaching ' + name + '…'); try { const pg = (await renderPlanFile(f, [1], true))[0]; if (!pg) throw new Error('Could not read the file'); const path = `projects/${pid}/plans/${p.id}-${key}.jpg`; const url = await S.store.putFile(path, dataUrlToBlob(pg.data), true); const views = (p.views || []).filter(v => v.key !== key); const fit = gridFit(p.grids, pg.grids); views.push({ key, name, surface, img: url, path, fit: fit || null, grids: pg.grids || [] }); const { rcpImg, rcpPath, ...rest } = p; if (rcpImg && key !== 'ceiling' && !views.some(v => v.key === 'ceiling')) views.push({ key: 'ceiling', name: 'Ceiling', surface: 'Ceiling', img: rcpImg, path: rcpPath }); await S.store.savePlan(pid, { ...rest, views }); await X.reloadProject(); b.done(); toast(name + ' layer added' + (fit ? ', aligned to the floor plan by its grid bubbles' : '')); plansDialog(); } catch (x) { b.done(); toast('Could not attach: ' + x.message, 6000); } }; }
  document.querySelectorAll('[data-elev]').forEach(bt => bt.onclick = () => linkElevation(S.plans.find(x => x.id === bt.dataset.elev)));
  document.querySelectorAll('[data-faces]').forEach(bt => bt.onclick = () => facePreview(S.plans.find(x => x.id === bt.dataset.faces)));
  if ($('plAuto')) $('plAuto').onclick = async () => { const eps = S.plans.filter(p => p.kind === 'elevation' || looksLikeElevation(p.labels, p.name)); if (!eps.length) return toast('No elevation sheets found. Upload the elevation PDF first.'); const b = busy('Linking elevations…'); let n = 0; const notes = []; try { for (const ep of eps) { try { const r = await autoLinkElevation(ep, { quiet: true }); if (r.links.length) n++; notes.push('<b>' + esc(ep.name) + '</b>: ' + (r.links.length ? r.links.length + ' faces linked' : 'not linked')); notes.push(...r.notes.map(esc)); } catch (e) { notes.push('<b>' + esc(ep.name) + '</b>: error ' + esc(e.message)); console.error(e); } } } finally { b.done(); } await X.reloadProject();
    const floors = S.plans.filter(p => p.kind !== 'elevation').map(p => `${esc(p.name)}: ${(p.lines || []).length / 4} wall lines, ${(p.grids || []).filter(g => Faces.GRID_RE.test(g.l)).length} grid bubbles, ${(p.zones || []).length} boundaries`);
    modal(`<h2>${n} of ${eps.length} elevation sheets linked</h2><p class="note">${notes.join('<br>')}</p><p class="note"><b>Floor plans:</b><br>${floors.join('<br>')}<br>A plan with 0 wall lines gives straight faces: drop the PLAN LINES file and run this again.</p><div class="act"><button class="go" id="naOk">OK</button></div>`, true); $('naOk').onclick = () => { closeModal(); plansDialog(); }; };
  document.querySelectorAll('[data-rcpx]').forEach(bt => bt.onclick = async () => { const p = S.plans.find(x => x.id === bt.dataset.rcpx), key = bt.dataset.vk; if (!(await confirmBox('Remove this layer?', 'Remove'))) return; const { rcpImg, rcpPath, ...rest } = p; let views = X.planViews(p).filter(v => v.key !== 'floor' && v.key !== key); const gone = X.planViews(p).find(v => v.key === key); await S.store.savePlan(pid, { ...rest, views }); if (gone && gone.path) S.store.deleteFile(gone.path); await X.reloadProject(); plansDialog(); });
  document.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => { const p = S.plans.find(x => x.id === b.dataset.del); const n = S.defects.filter(d => d.plan === p.id).length; if (!(await confirmBox(`Delete the plan "${p.name}"?${n ? ` ${n} pinned defects will lose their pin (the defects are kept).` : ''}`, 'Delete'))) return; await S.store.deletePlan(pid, p.id); if (p.path) S.store.deleteFile(p.path); await X.reloadProject(); plansDialog(); });
  $('plSave').onclick = async () => { const b = busy('Saving…'); await collect(); b.done(); closeModal(); await X.reloadProject(); toast('Plans saved'); };
}
// Render a PDF page (or image) to a plan-sized JPEG. Used for ceiling plans and other single-sheet attachments.
export async function renderPlanFile(f, pagesWanted, withGrids) {
  const out = [];
  if (/pdf/.test(f.type) || /\.pdf$/i.test(f.name)) {
    const pdfjs = await import('../lib/pdfjs/pdf.min.mjs'); pdfjs.GlobalWorkerOptions.workerSrc = new URL('../lib/pdfjs/pdf.worker.min.mjs', import.meta.url).href;
    const doc = await pdfjs.getDocument({ data: await f.arrayBuffer() }).promise;
    for (const n of (pagesWanted || [1])) { if (n > doc.numPages) continue; const pg = await doc.getPage(n); const v1 = pg.getViewport({ scale: 1 }); const scale = Math.min(4, 3000 / Math.max(v1.width, v1.height)); const vp = pg.getViewport({ scale }); const c = document.createElement('canvas'); c.width = Math.round(vp.width); c.height = Math.round(vp.height); const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); await pg.render({ canvasContext: x, viewport: vp }).promise; let grids = []; if (withGrids) { try { grids = await extractPdfGrids(pg, v1); } catch (e) {} } out.push({ data: c.toDataURL('image/jpeg', 0.72), w: c.width, h: c.height, grids }); }
  } else { const c = await compressImage(f, 3000, 0.75); out.push({ data: c.dataUrl, w: c.w, h: c.h }); }
  return out;
}
const unitsCentre = fp => { const u = (fp.zones || []).filter(z => z.kind === 'unit' && z.poly && z.poly.length > 2); if (!u.length) return [0.5, 0.5]; const pts = u.flatMap(z => z.poly); return [pts.reduce((a, p) => a + p[0], 0) / pts.length, pts.reduce((a, p) => a + p[1], 0) / pts.length]; };
// A straight a-b link from the tapping wizard gets the stepped face path along the same wall, when the plan carries wall lines.
function withPath(link, fp) {
  if (!fp) return link; const a = link.a, b = link.b, dx = b[0] - a[0], dy = b[1] - a[1]; const c = unitsCentre(fp);
  const side = Math.abs(dx) >= Math.abs(dy) ? (c[1] > (a[1] + b[1]) / 2 ? 'top' : 'bottom') : (c[0] > (a[0] + b[0]) / 2 ? 'left' : 'right');
  const uA = Faces.toUV(side, a)[0], uB = Faces.toUV(side, b)[0], v = (Faces.toUV(side, a)[1] + Faces.toUV(side, b)[1]) / 2;
  const path = Faces.deriveFacePath(fp.lines, side, [Math.min(uA, uB), Math.max(uA, uB)], [v - 0.08, v + 0.08], { zones: fp.zones });
  return { ...link, side, axis: Faces.isAlong(side) ? 'x' : 'y', gmap: [[link.ea, uA], [link.eb, uB]], path };
}

// Adjust one face line on the floor plan: the existing line is shown in red on the floor plan with its corners; drag a corner,
// tap the line to add one, tap a corner then Delete to remove it. Saving updates the link and re-maps every pin on the elevation.
export async function editFace(ep, idx, stage, back) {
  const links = (ep.links && ep.links.length) ? ep.links : (ep.link ? [ep.link] : []); const L = links[idx]; if (!L) return;
  const fp = S.plans.find(q => q.id === L.planId); if (!fp) return toast('That face points at a floor plan that no longer exists');
  const keep = ZE && ZE.faceEdit ? ZE.faceEdit : null; if (ZE) await close(true);
  const FE = keep && keep.ep.id === ep.id && keep.idx === idx ? keep : { ep, idx, L: { ...L }, band: L.band ? L.band.slice() : null, bandX: L.bandX ? L.bandX.slice() : null, path: null };
  if (back) FE.back = back;
  FE.stage = stage || 'band';
  const PV = X.PV;
  if (FE.stage === 'band') {
    // stage 1: the band on the elevation, with the other faces' bands shown for context
    await X.showPlan(ep.id); X.setTab('plan'); await zoneEditor(PV); if (!ZE) return;
    ZE.faceEdit = FE; ZE.zones = links.map((l, i) => { const b = i === idx ? (FE.band || l.band || [0.1, 0.9]) : (l.band || [0.1, 0.9]), bx = i === idx ? (FE.bandX || l.bandX || [0.05, 0.95]) : (l.bandX || [0.05, 0.95]); return { id: '__band' + i, kind: i === idx ? 'band' : 'bandro', name: l.face || 'face', poly: [[bx[0], b[0]], [bx[1], b[0]], [bx[1], b[1]], [bx[0], b[1]]] }; });
    const bz = ZE.zones.find(z => z.id === '__band' + idx); PV.setZones(ZE.zones); PV.selectZone(bz); PV.zoomTo(bz.poly[0][0] - 0.02, bz.poly[0][1] - 0.08, bz.poly[2][0] + 0.02, bz.poly[2][1] + 0.08);
    // bands that share an edge with this one move together, so storeys never overlap or leave a gap
    const rectOf = P => ({ x0: Math.min(...P.map(p => p[0])), x1: Math.max(...P.map(p => p[0])), y0: Math.min(...P.map(p => p[1])), y1: Math.max(...P.map(p => p[1])) });
    const polyOf = r => [[r.x0, r.y0], [r.x1, r.y0], [r.x1, r.y1], [r.x0, r.y1]];
    FE.prev = rectOf(bz.poly); FE.others = FE.others || {}; const rects = new Map(ZE.zones.filter(o => o.kind === 'bandro').map(o => [o.id, rectOf(o.poly)]));
    const base = PV.o.onZoneEdit;
    PV.o.onZoneEdit = (z, kind, dx, dy) => { base && base(z, kind, dx, dy); if (z !== bz) return; const cur = rectOf(bz.poly), old = FE.prev; let moved = false;
      ZE.zones.forEach((o, i) => { if (o === bz || o.kind !== 'bandro') return; const r = rects.get(o.id); let ch = false;
        const overlapX = Math.min(r.x1, old.x1) - Math.max(r.x0, old.x0) > 0.02, overlapY = Math.min(r.y1, old.y1) - Math.max(r.y0, old.y0) > 0.02;
        if (overlapX) { for (const [mine, theirs] of [['y0', 'y1'], ['y1', 'y0'], ['y0', 'y0'], ['y1', 'y1']]) if (cur[mine] !== old[mine] && Math.abs(r[theirs] - old[mine]) < 0.008) { r[theirs] = cur[mine]; ch = true; } }
        if (overlapY) { for (const [mine, theirs] of [['x0', 'x1'], ['x1', 'x0'], ['x0', 'x0'], ['x1', 'x1']]) if (cur[mine] !== old[mine] && Math.abs(r[theirs] - old[mine]) < 0.008) { r[theirs] = cur[mine]; ch = true; } }
        if (ch) { FE.others[+o.id.replace('__band', '')] = { band: [+r.y0.toFixed(4), +r.y1.toFixed(4)], bandX: [+r.x0.toFixed(4), +r.x1.toFixed(4)] }; moved = true; }
        o.poly = polyOf(r); });   // always rebuilt from its rectangle, so a corner the drag happened to share stays square
      FE.prev = cur; PV._drawZones(); };
  } else {
    await X.showPlan(fp.id); X.setTab('plan'); await zoneEditor(PV); if (!ZE) return;
    const path = (FE.path || (L.path && L.path.length > 1 ? L.path : [L.a, L.b])).map(p => [p[0], p[1]]);
    const fz = { id: '__face', kind: 'face', name: (L.face || 'Face') + ' (' + ep.name + ')', poly: path };
    ZE.faceEdit = FE; PV.guides = (PV.guides || []).filter(g => JSON.stringify(g.path || g) !== JSON.stringify(L.path)); ZE.zones.push(fz); PV.setZones(ZE.zones); PV.selectZone(fz); PV.hideKinds = new Set(['item']);
    const xs = path.map(p => p[0]), ys = path.map(p => p[1]); PV.zoomTo(Math.min(...xs) - 0.03, Math.min(...ys) - 0.06, Math.max(...xs) + 0.03, Math.max(...ys) + 0.06);
  }
  panel();
}
function facePanel() {
  const el = $('zonePanel'), PV = ZE.PV, FE = ZE.faceEdit; el.classList.remove('collapsed'); el.classList.add('show');
  if (PV.mode === 'draw') { el.innerHTML = `<div class="zhead"><h3>Drawing the face line</h3></div><div class="zbody"><p class="note">Tap each corner of the outside wall in order, left to right as seen on the elevation. Taps snap to the drawing and to the boundaries. Press Finish when the last corner is done.</p><div class="zb"><button id="zfdU">↶ Undo last point</button><button class="go" id="zfdOk">Finish</button><button id="zfdX">Cancel</button></div></div>`;
    $('zfdU').onclick = () => { PV.undoPoint(); };
    $('zfdOk').onclick = () => PV.finishDraw();
    $('zfdX').onclick = () => { PV.setMode('zones'); PV.selectZone(ZE.zones.find(z => z.id === '__face')); panel(); };
    return; }
  if (FE.stage === 'band') {
    const bz = ZE.zones.find(z => z.id === '__band' + FE.idx); if (!bz) return; if (PV.selZone !== bz) PV.selectZone(bz);
    el.innerHTML = `<div class="zhead"><h3>1 of 2 · Band on the elevation: ${esc(FE.L.face || 'face')}</h3><button id="zfNext" class="go">Next: line on the floor plan ›</button></div><div class="zbody">
    <p class="note">The blue box is the part of this elevation that belongs to this face and storey: pins inside it land on <b>${esc((S.plans.find(q => q.id === FE.L.planId) || {}).name || '')}</b>. Drag its corners so it covers that storey from floor level to the underside of the next floor (or the roof), and the full width of the face. The dashed boxes are the other faces on this sheet; an edge they share with this box moves with it, so storeys never overlap.</p>
    <div class="act" style="justify-content:flex-start;flex-wrap:wrap"><button id="zfUndo">Undo</button><button id="zfSaveB">Save band only</button><button id="zfCancel">Cancel</button></div></div>`;
    const grab = () => { const xs = bz.poly.map(p => p[0]), ys = bz.poly.map(p => p[1]); FE.band = [+Math.min(...ys).toFixed(4), +Math.max(...ys).toFixed(4)]; FE.bandX = [+Math.min(...xs).toFixed(4), +Math.max(...xs).toFixed(4)]; };
    $('zfNext').onclick = async () => { grab(); ZE.dirty = false; try { await editFace(FE.ep, FE.idx, 'line'); } catch (e) { console.error(e); toast('Could not open the floor plan step: ' + e.message, 6000); } };
    $('zfSaveB').onclick = async () => { grab(); FE.path = null; await saveFace(); };
    $('zfUndo').onclick = undo;
    $('zfCancel').onclick = async () => { const epId = FE.ep.id; ZE.dirty = false; await close(); await X.showPlan(epId); };
    return;
  }
  const fz = ZE.zones.find(z => z.id === '__face'); if (!fz) return; if (PV.selZone !== fz) PV.selectZone(fz);
  el.innerHTML = `<div class="zhead"><h3>2 of 2 · Line on the floor plan: ${esc(FE.L.face || 'face')}</h3><button id="zfSave" class="go">Save face</button></div><div class="zbody">
  <p class="note">The red line is where this part of the elevation sits on <b>${esc(ZE.plan.name)}</b>. Drag a corner to move it (it snaps to the drawing). Tap the line to add a corner. Tap a corner, then Delete (or the button below) to remove it. ${PV.selVertex != null ? '<b>Corner ' + (PV.selVertex + 1) + ' of ' + fz.poly.length + ' selected.</b>' : ''}</p>
  <div class="act" style="justify-content:flex-start;flex-wrap:wrap"><button id="zfDraw">✏ Redraw this line</button><button id="zfBack">‹ Back to the band</button><button id="zfDel" ${PV.selVertex == null ? 'disabled' : ''}>Delete corner</button><button id="zfUndo">Undo</button><button id="zfReset">Start again</button><button id="zfCancel">Cancel</button></div></div>`;
  $('zfSave').onclick = () => { FE.path = fz.poly.map(p => [p[0], p[1]]); saveFace(); };
  $('zfBack').onclick = async () => { FE.path = fz.poly.map(p => [p[0], p[1]]); ZE.dirty = false; await editFace(FE.ep, FE.idx, 'band'); };
  $('zfDraw').onclick = () => { ZE.drawKind = 'face'; PV.selectZone(null); PV.startDraw('', false, 2); panel(); };
  $('zfDel').onclick = () => { if (PV.deleteVertex()) { ZE.dirty = true; facePanel(); } };
  $('zfUndo').onclick = undo;
  $('zfReset').onclick = () => { snap(); const L = FE.L; fz.poly = (L.path && L.path.length > 1 ? L.path : [L.a, L.b]).map(p => [p[0], p[1]]); PV.setZones(ZE.zones); PV.selectZone(fz); ZE.dirty = false; facePanel(); };
  $('zfCancel').onclick = async () => { const epId = FE.ep.id, planId = FE.L.planId, back = FE.back; ZE.dirty = false; await close(); if (back === 'plan') { await X.showPlan(planId); await zoneEditor(X.PV); } else await X.showPlan(epId); };
}
async function saveFace() {
  const FE = ZE.faceEdit, { ep, idx } = FE;
  const ep2 = S.plans.find(q => q.id === ep.id) || ep; const links = ((ep2.links && ep2.links.length) ? ep2.links : (ep2.link ? [ep2.link] : [])).map(l => ({ ...l }));
  const L = links[idx]; if (!L) return;
  if (FE.band) L.band = FE.band; if (FE.bandX) L.bandX = FE.bandX;
  Object.entries(FE.others || {}).forEach(([i, o]) => { if (links[i] && +i !== idx) { links[i].band = o.band; links[i].bandX = o.bandX; links[i].edited = true; } });
  if (FE.path && FE.path.length > 1) {
    const path = FE.path.map(p => [+p[0].toFixed(4), +p[1].toFixed(4)]);
    const fp = S.plans.find(q => q.id === L.planId) || ZE.plan;
    const side = L.side || (() => { const a = path[0], b = path[path.length - 1], c = unitsCentre(fp); return Math.abs(b[0] - a[0]) >= Math.abs(b[1] - a[1]) ? (c[1] > (a[1] + b[1]) / 2 ? 'top' : 'bottom') : (c[0] > (a[0] + b[0]) / 2 ? 'left' : 'right'); })();
    L.path = path; L.side = side; L.axis = Faces.isAlong(side) ? 'x' : 'y'; L.a = path[0]; L.b = path[path.length - 1];
    if (!L.gmap || L.gmap.length < 2) L.gmap = [[L.ea, Faces.toUV(side, L.a)[0]], [L.eb, Faces.toUV(side, L.b)[0]]];
  }
  L.edited = true;
  const { link: _old, ...rest } = ep2;
  const b = busy('Saving the face…');
  try { await S.store.savePlan(S.project.id, { ...rest, links }); ZE.dirty = false; await X.reloadProject(); const k = await X.remapElevationPins(ep.id); b.done(); toast('Face saved' + (k ? '; ' + k + ' pin' + (k === 1 ? '' : 's') + ' re-mapped' : ''), 4000); }
  catch (e) { b.done(); toast('Could not save: ' + e.message, 5000); return; }
  const planId = L.planId, epId = ep.id, back = FE.back; await close(true); Nav.closed('zones');
  if (back === 'plan') { await X.showPlan(planId); await zoneEditor(X.PV); } else await X.showPlan(epId);
}
// Wizard: mark a plan as an elevation and link it to a floor plan by tapping the two ends of the building face on each.
export async function linkElevation(ep) {
  const floors = S.plans.filter(q => q.id !== ep.id && q.kind !== 'elevation'); if (!floors.length) return toast('Upload the floor plan first');
  const existing = (ep.links && ep.links.length) ? ep.links : (ep.link ? [ep.link] : []);
  modal(`<h2>Link elevation: ${esc(ep.name)}</h2><p>Pins dropped on this elevation will also appear on the floor plan, and the report will show both. Link one <b>face and storey</b> at a time: for a two-storey building, link the ground floor band of the east elevation to the ground floor plan, then the first floor band to the first floor plan, and so on for each face. You will tap the top-left and bottom-right of that storey's band on the elevation, then the two ends of the face on the floor plan, then the same two ends on the elevation.</p>${existing.length ? '<p class="note">Linked so far: ' + existing.map((l, i) => esc(l.face || 'face') + ' → ' + esc((S.plans.find(q => q.id === l.planId) || {}).name || '?') + ` <button class="btn small" data-fe="${i}" data-stage="band">Band</button> <button class="btn small" data-fe="${i}" data-stage="line">Line</button>`).join('; ') + '. Adding another keeps those.</p>' : ''}
    <label class="f">Floor plan this elevation belongs to<select id="leF">${floors.map(f => `<option value="${esc(f.id)}" ${ep.link && ep.link.planId === f.id ? 'selected' : ''}>${esc(f.name)}</option>`).join('')}</select></label>
    <label class="f">Face and storey<input id="leN" value="" placeholder="e.g. East, ground floor"></label>
    <p class="note" id="leAuto"></p>
    <div class="act"><button id="leX">Cancel</button>${Faces.readElevationSheet(ep).length ? '<button class="go" id="leAll">Link everything automatically</button>' : ''}<button id="leGrid" style="display:none">Auto-link using grid bubbles</button><button id="leTrace">Trace the face by tapping</button><button class="go" id="leGo">Link by tapping</button></div>`, false, { back: plansDialog });
  $('leX').onclick = closeModal;
  document.querySelectorAll('#modal [data-fe]').forEach(b => b.onclick = () => { closeModal(); editFace(ep, +b.dataset.fe, b.dataset.stage || 'band').catch(e => toast('Could not open the editor: ' + e.message, 6000)); });
  if ($('leAll')) $('leAll').onclick = async () => { closeModal(); const b = busy('Reading the sheet…'); try { await autoLinkElevation(ep); } finally { b.done(); } };
  const common = () => { const fp = floors.find(q => q.id === $('leF').value); if (!fp || !fp.grids || !ep.grids) return []; const pl = new Set(fp.grids.map(g => g.l)); return [...new Set(ep.grids.filter(g => pl.has(g.l)).map(g => g.l))]; };
  const upd = () => { const c = common(); $('leGrid').style.display = c.length >= 2 ? '' : 'none'; $('leAuto').textContent = c.length >= 2 ? `Both drawings carry grid bubbles ${c.slice(0, 3).join(', ')}… (${c.length} in common), so the link can be worked out from those: you only tap the storey band on the elevation and once on the face on the floor plan.` : 'No shared grid bubbles found between the two drawings; link by tapping the face ends.'; };
  $('leF').onchange = upd; upd();
  $('leGrid').onclick = async () => {
    const fid = $('leF').value, face = $('leN').value.trim(), fp = floors.find(q => q.id === fid); closeModal(); if (ZE) await close(true);
    const t1 = await X.pickPoint(ep.id, 'Elevation (1 of 3): tap the TOP-LEFT of the ' + (face || 'storey') + ' band, i.e. the top of that storey at the left end of the drawing'); if (!t1) return;
    const t2 = await X.pickPoint(ep.id, 'Elevation (2 of 3): tap the BOTTOM-RIGHT of the band, i.e. the floor level of that storey at the right end of the drawing'); if (!t2) return;
    const f = await X.pickPoint(fid, 'Floor plan (3 of 3): tap anywhere ON THE OUTSIDE WALL of the face this elevation shows'); if (!f) return;
    const bandY = [Math.min(t1.y, t2.y) - 0.02, Math.max(t1.y, t2.y) + 0.02], bandX = [Math.min(t1.x, t2.x) - 0.03, Math.max(t1.x, t2.x) + 0.03];
    const eg = ep.grids.filter(g => g.x >= bandX[0] && g.x <= bandX[1] && g.y >= bandY[0] - 0.25 && g.y <= bandY[1]);   // bubbles sit above the drawing
    const f0 = Faces.faceFromGrids(ep, { ...fp, grids: gridsOf(fp) }, eg, [bandY[0] + 0.02, bandY[1] - 0.02], [bandX[0] + 0.03, bandX[1] - 0.03], { v: null });
    if (!f0) { toast('Could not find two shared grid bubbles in that band; link by tapping instead', 6000); return; }
    // the tap on the outside wall says which side of the building this is, when the grids alone cannot tell
    const vTap = Faces.toUV(f0.side, [f.x, f.y])[1], vA = Faces.toUV(f0.side, f0.a)[1];
    if (!f0.path) { f0.a = Faces.fromUV(f0.side, Faces.toUV(f0.side, f0.a)[0], vTap); f0.b = Faces.fromUV(f0.side, Faces.toUV(f0.side, f0.b)[0], vTap); }
    else if (Math.abs(vTap - vA) > 0.12) { const other = { top: 'bottom', bottom: 'top', left: 'right', right: 'left' }[f0.side]; const f1 = Faces.faceFromGrids(ep, { ...fp, grids: gridsOf(fp) }, eg, f0.band, f0.bandX); if (f1 && f1.path && Math.abs(Faces.toUV(other, Faces.pathAt(f1.path, other, Faces.toUV(other, [f.x, f.y])[0]) || f1.a)[1] - vTap) < Math.abs(vTap - vA)) Object.assign(f0, f1); }
    const L = { l: f0.grids[0] }, R = { l: f0.grids[1] };
    const link = { planId: fid, face, ...f0, manual: true };
    const { link: _old, ...rest } = ep; const existing2 = (ep.links && ep.links.length) ? ep.links : (ep.link ? [ep.link] : []); const links = existing2.filter(l => !(l.face === face && l.planId === fid)); links.push(link);
    await S.store.savePlan(S.project.id, { ...rest, kind: 'elevation', face: links.map(l => l.face).filter(Boolean).join(' / '), links, zones: ep.zones || [] }); await X.reloadProject(); try { const k = await X.remapElevationPins(ep.id); if (k) toast(k + ' existing pins re-mapped', 3000); } catch (e) {} await X.showPlan(ep.id);
    toast(`Linked ${face || 'face'} using grids ${L.l} to ${R.l}. Drop a pin to check it lands in the right unit.`, 7000);
  };
  $('leTrace').onclick = async () => {
    const fid = $('leF').value, face = $('leN').value.trim(), fp = floors.find(q => q.id === fid); closeModal(); if (ZE) await close(true);
    const t1 = await X.pickPoint(ep.id, 'Elevation (1 of 4): tap the TOP-LEFT of the ' + (face || 'storey') + ' band'); if (!t1) return;
    const t2 = await X.pickPoint(ep.id, 'Elevation (2 of 4): tap the BOTTOM-RIGHT of the band'); if (!t2) return;
    const ea = await X.pickPoint(ep.id, 'Elevation (3 of 4): tap the LEFT end of the building at ground level'); if (!ea) return;
    const eb = await X.pickPoint(ep.id, 'Elevation (4 of 4): tap the RIGHT end of the building'); if (!eb) return;
    const pts = []; while (true) { const q = await X.pickPoint(fid, `Floor plan: tap each corner of the outside wall in order, LEFT to RIGHT as seen on the elevation (${pts.length} so far). Press Cancel when the last corner is done.`); if (!q) break; pts.push([q.x, q.y]); }
    if (pts.length < 2) return toast('At least two corners are needed', 5000);
    const a = pts[0], b = pts[pts.length - 1], dx = b[0] - a[0], dy = b[1] - a[1]; const side = Math.abs(dx) >= Math.abs(dy) ? (unitsCentre(fp)[1] > (a[1] + b[1]) / 2 ? 'top' : 'bottom') : (unitsCentre(fp)[0] > (a[0] + b[0]) / 2 ? 'left' : 'right');
    const path = pts.map(q => [+q[0].toFixed(4), +q[1].toFixed(4)]); const uA = Faces.toUV(side, a)[0], uB = Faces.toUV(side, b)[0];
    const link = { planId: fid, face, band: [Math.min(t1.y, t2.y), Math.max(t1.y, t2.y)], bandX: [Math.min(t1.x, t2.x), Math.max(t1.x, t2.x)], a, b, ea: ea.x, eb: eb.x, side, axis: Faces.isAlong(side) ? 'x' : 'y', gmap: [[ea.x, uA], [eb.x, uB]], path, traced: true };
    const { link: _old, ...rest } = ep; const links = existing.filter(l => !(l.face === face && l.planId === fid)); links.push(link);
    await S.store.savePlan(S.project.id, { ...rest, kind: 'elevation', face: links.map(l => l.face).filter(Boolean).join(' / '), links, zones: ep.zones || [] }); await X.reloadProject(); try { const k = await X.remapElevationPins(ep.id); if (k) toast(k + ' existing pins re-mapped', 3000); } catch (e) {} await X.showPlan(ep.id);
    toast('Linked along ' + pts.length + ' corners. Pins on this elevation now land on ' + fp.name + ' as well.', 6000);
  };
  $('leGo').onclick = async () => {
    const fid = $('leF').value, face = $('leN').value.trim(); closeModal(); if (ZE) await close(true);
    const t1 = await X.pickPoint(ep.id, 'Elevation (1 of 6): tap the TOP-LEFT of the ' + (face || 'storey') + ' band: the top of that storey, at the left end of the drawing'); if (!t1) return;
    const t2 = await X.pickPoint(ep.id, 'Elevation (2 of 6): tap the BOTTOM-RIGHT of the band: the floor level of that storey, at the right end of the drawing'); if (!t2) return;
    const a = await X.pickPoint(fid, 'Floor plan (3 of 6): tap the OUTSIDE CORNER of the building at the LEFT end of this face, as you see it on the elevation'); if (!a) return;
    const b = await X.pickPoint(fid, 'Floor plan (4 of 6): tap the outside corner at the RIGHT end of the same face (should be well away from the last tap)'); if (!b) return;
    if (Math.hypot(a.x - b.x, a.y - b.y) < 0.08) return toast('Those two floor plan points are almost the same spot. Start again and tap the two far ends of the face.', 7000);
    const ea = await X.pickPoint(ep.id, 'Elevation (5 of 6): tap the SAME left corner of the building on the elevation, at ground level'); if (!ea) return;
    const eb = await X.pickPoint(ep.id, 'Elevation (6 of 6): tap the SAME right corner of the building on the elevation'); if (!eb) return;
    if (Math.abs(eb.x - ea.x) < 0.08) return toast('The two elevation points are too close together. Start again and tap the two far ends of the building.', 7000);
    const link = { ...withPath({ planId: fid, face, band: [Math.min(t1.y, t2.y), Math.max(t1.y, t2.y)], bandX: [Math.min(t1.x, t2.x), Math.max(t1.x, t2.x)], a: [a.x, a.y], b: [b.x, b.y], ea: ea.x, eb: eb.x }, floors.find(q => q.id === fid)), manual: true };
    const { link: _old, ...rest } = ep; const links = existing.filter(l => !(l.face === face && l.planId === fid) && !(l.planId === fid && Math.abs((l.band ? (l.band[0] + l.band[1]) / 2 : -1) - (link.band[0] + link.band[1]) / 2) < 0.02)); links.push(link);
    await S.store.savePlan(S.project.id, { ...rest, kind: 'elevation', face: links.map(l => l.face).filter(Boolean).join(' / '), links, zones: ep.zones || [] }); await X.reloadProject(); try { const k = await X.remapElevationPins(ep.id); if (k) toast(k + ' existing pins re-mapped', 3000); } catch (e) {} await X.showPlan(ep.id);
    toast('Linked. Pins on this elevation now land on ' + (floors.find(f => f.id === fid) || {}).name + ' as well.', 6000);
  };
}
// A sheet is an elevation when its drawing titles say so (and none says floor plan), or when the file name does.
export function looksLikeElevation(labels, name) {
  const titles = (labels || []).filter(l => Faces.isElevTitle(l.t));
  if (titles.length) return !(labels || []).some(l => /floor plan/i.test(l.t));
  return /elev/i.test(name || '') && !/plan/i.test(name || '');
}
const LEVEL_ORDER = ['basement', 'lower', 'ground', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth'];
export const levelRank = l => { const t = String(l || '').toLowerCase(); const i = LEVEL_ORDER.findIndex(k => t.includes(k)); if (i >= 0) return i; const m = /(?:level|l)\s*(\d+)/i.exec(t); if (m) return 1 + +m[1]; const n = parseInt(t, 10); return isNaN(n) ? 2 : 1 + n; };
// grid bubbles for a floor plan; when a sheet's bubbles are drawn as outlines and could not be read, borrow them from a sibling
// sheet of the same block and size (the same building drawn in the same frame)
export function gridsOf(fp) {
  const ok = g => (g || []).filter(x => Faces.GRID_RE.test(x.l) && /[A-Z]/.test(x.l)).length >= 2;
  if (ok(fp.grids)) return fp.grids;
  const sib = S.plans.find(q => q.id !== fp.id && q.kind !== 'elevation' && (q.block || '') === (fp.block || '') && q.w === fp.w && q.h === fp.h && ok(q.grids));
  return sib ? sib.grids : (fp.grids || []);
}
// Link an elevation sheet to the floor plans without any tapping. Reads the drawing titles (block, face), the grid bubbles above
// each drawing (which floor plan, which way round, where along the face) and the level markers (which storey band), then derives the
// stepped face path from the floor plan's wall lines. Returns { links, notes } and saves the plan.
export async function autoLinkElevation(ep, opt = {}) {
  const notes = [], links = [];
  const drawings = Faces.readElevationSheet(ep);
  if (!drawings.length) { if (!opt.quiet) toast('No elevation titles or grid bubbles could be read on this sheet, so it has to be linked by tapping.', 7000); return { links, notes: ['no readable titles or grid bubbles'] }; }
  const floors = S.plans.filter(q => q.id !== ep.id && q.kind !== 'elevation');
  for (const dr of drawings) {
    // one drawing can show two buildings side by side: split its grid bubbles by the block letter they start with
    const groups = {}; dr.row.items.filter(g => /[A-Z]/.test(g.l)).forEach(g => { const k = g.l.length >= 2 ? g.l[0] : '_'; (groups[k] = groups[k] || []).push(g); });
    for (const [k, items] of Object.entries(groups)) {
      if (items.length < 2) continue;
      if (items.length < 3 && !dr.block) { notes.push(`${dr.title}: only grids ${items.map(g => g.l).join(', ')} are shown and the title names no block, so this face is left for tracing by tapping`); continue; }
      const xs = items.map(g => g.x), bandX = [Math.min(...xs) - 0.04, Math.max(...xs) + 0.04];
      // floor plans whose grids carry these labels, grouped by block
      const labs = new Set(items.map(g => g.l));
      // the block is the one whose floor plans carry most of these grid labels (a stray label from a locality plan does not count);
      // the title's block letter only breaks ties
      const hits = fp => new Set(gridsOf(fp).filter(g => labs.has(g.l)).map(g => g.l)).size;
      const byBlock = {}; floors.forEach(fp => { const h = hits(fp); if (h >= 2) (byBlock[fp.block || ''] = byBlock[fp.block || ''] || []).push({ fp, h }); });
      const blocks = Object.keys(byBlock).map(b => ({ b, best: Math.max(...byBlock[b].map(x => x.h)), n: byBlock[b].length })).sort((x, y) => y.best - x.best || ((dr.block || '').toUpperCase() === y.b.toUpperCase()) - ((dr.block || '').toUpperCase() === x.b.toUpperCase()) || y.n - x.n);
      if (!blocks.length) { notes.push(`${dr.title}: no floor plan carries grids ${[...labs].slice(0, 4).join(', ')}`); continue; }
      const blk = blocks[0].b, storeys = byBlock[blk].map(x => x.fp).sort((a, b) => levelRank(a.level) - levelRank(b.level) || (a.order || 0) - (b.order || 0));
      const bands = Faces.storeyBands(dr, storeys.length);
      storeys.forEach((fp, i) => {
        const f = Faces.faceFromGrids({ ...ep, grids: ep.grids }, { ...fp, grids: gridsOf(fp) }, items, bands[i], bandX);
        if (!f) { notes.push(`${dr.title}: could not match grids to ${fp.name}`); return; }
        const face = [dr.face || dr.title, fp.level || ('level ' + (i + 1))].filter(Boolean).join(', ');
        links.push({ planId: fp.id, face, ...f, auto: true, title: dr.title });
        notes.push(`${face} → ${fp.name} (${f.side} face, grids ${f.grids[0]} to ${f.grids[1]}, ${f.path ? f.path.length / 2 + ' steps' : 'straight: no wall lines found'}${dr.levels.length ? '' : ', storey bands split evenly: no level markers read'})`);
      });
    }
  }
  // faces you adjusted or traced by hand are kept; only automatic ones are rebuilt
  const kept = ((ep.links && ep.links.length) ? ep.links : []).filter(l => l.edited || l.traced || l.manual);
  kept.forEach(k => { const i = links.findIndex(l => l.planId === k.planId && (l.face || '').toLowerCase() === (k.face || '').toLowerCase()); if (i >= 0) links[i] = k; else links.push(k); notes.push(`${k.face}: kept as you adjusted it`); });
  if (links.length) {
    const { link: _old, ...rest } = ep;
    await S.store.savePlan(S.project.id, { ...rest, kind: 'elevation', face: [...new Set(links.map(l => l.face.split(',')[0]))].join(' / '), links, zones: ep.zones || [] });
    ep.links = links; ep.kind = 'elevation';
    try { const k = await X.remapElevationPins(ep.id); if (k) notes.push(`${k} existing pin${k === 1 ? '' : 's'} on this sheet re-mapped to the floor plans`); } catch (e) { console.warn(e); }
  }
  if (!opt.quiet) { await X.reloadProject(); if (links.length) facePreview(S.plans.find(q => q.id === ep.id) || ep, notes); else toast('Could not link: ' + notes.join('; '), 9000); }
  return { links, notes };
}
// Show the floor plans with the derived face paths drawn on them, so the links can be checked at a glance.
export async function facePreview(ep, notes) {
  const links = (ep.links && ep.links.length) ? ep.links : [];
  const byPlan = {}; links.forEach(l => { (byPlan[l.planId] = byPlan[l.planId] || []).push(l); });
  const cols = ['#e11', '#06c', '#190', '#d60', '#909', '#088'];
  // the elevation itself, with each face's band drawn on it
  let elevImg = '';
  try { const im = await loadImage(await S.store.resolveUrl(ep.img)); const c = document.createElement('canvas'); const sc = Math.min(1, 1400 / im.width); c.width = Math.round(im.width * sc); c.height = Math.round(im.height * sc); const x = c.getContext('2d'); x.drawImage(im, 0, 0, c.width, c.height);
    links.forEach((l, i) => { const b = l.band || [0, 1], bx = l.bandX || [0, 1]; x.strokeStyle = cols[i % cols.length]; x.lineWidth = 4; x.setLineDash([]); x.strokeRect(bx[0] * c.width, b[0] * c.height, (bx[1] - bx[0]) * c.width, (b[1] - b[0]) * c.height); x.fillStyle = x.strokeStyle; x.font = 'bold 22px sans-serif'; x.fillText(l.face || '', bx[0] * c.width + 10, b[0] * c.height + 26); });
    elevImg = `<p><b>${esc(ep.name)}</b>: each box is the part of the sheet that belongs to one face and storey ${links.map((l, i) => `<span style="color:${cols[i % cols.length]}">■ ${esc(l.face)}</span> <button class="btn small" data-fe="${i}" data-stage="band">Band</button> <button class="btn small" data-fe="${i}" data-stage="line">Line</button>`).join(' ')}</p><img src="${c.toDataURL('image/jpeg', 0.8)}" style="max-width:100%;border:1px solid #ccc">`; } catch (e) {}
  const imgs = await Promise.all(Object.entries(byPlan).map(async ([pid, ls]) => { const fp = S.plans.find(q => q.id === pid); if (!fp) return ''; const im = await loadImage(await S.store.resolveUrl(fp.img)); const c = document.createElement('canvas'); const sc = Math.min(1, 1400 / im.width); c.width = Math.round(im.width * sc); c.height = Math.round(im.height * sc); const x = c.getContext('2d'); x.drawImage(im, 0, 0, c.width, c.height);
    ls.forEach((l, i) => { x.strokeStyle = cols[links.indexOf(l) % cols.length]; x.lineWidth = 5; x.lineJoin = 'round'; const pts = l.path && l.path.length > 1 ? l.path : [l.a, l.b]; x.beginPath(); pts.forEach((p, j) => x[j ? 'lineTo' : 'moveTo'](p[0] * c.width, p[1] * c.height)); x.stroke(); x.fillStyle = x.strokeStyle; x.font = 'bold 22px sans-serif'; const m = pts[Math.floor(pts.length / 2)]; x.fillText(l.face || '', m[0] * c.width + 8, m[1] * c.height - 8); });
    return `<p><b>${esc(fp.name)}</b> (${(fp.lines || []).length / 4} wall lines, ${(fp.grids || []).filter(g => Faces.GRID_RE.test(g.l)).length} grid bubbles): ${ls.map((l, i) => `<span style="color:${cols[links.indexOf(l) % cols.length]}">■ ${esc(l.face)}${l.path ? '' : ' (straight)'}</span>`).join(' ')}</p><img src="${c.toDataURL('image/jpeg', 0.8)}" style="max-width:100%;border:1px solid #ccc">`; }));
  modal(`<h2>Faces linked: ${esc(ep.name)}</h2><p>Each coloured line is where that part of the elevation sits on the floor plan, following the steps in the building. Pins dropped on the elevation land on these lines, just inside the wall. If a line follows the wrong wall, press <b>Band</b> to adjust its box on the elevation or <b>Line</b> to adjust its line on the floor plan; pins already on the elevation move with it. Straight lines mean the floor plan has no wall lines to trace: drop the PLAN LINES file, then Link elevations automatically.</p>${elevImg}${imgs.join('')}${notes && notes.length ? '<p class="note">' + notes.map(esc).join('<br>') + '</p>' : ''}<div class="act"><button class="go" id="fpOk">Done</button></div>`, true, { back: plansDialog });
  $('fpOk').onclick = () => { closeModal(); plansDialog(); };
  document.querySelectorAll('[data-fe]').forEach(b => b.onclick = () => { closeModal(); editFace(ep, +b.dataset.fe, b.dataset.stage || 'band').catch(e => toast('Could not open the editor: ' + e.message, 6000)); });
}
export async function uploadPlans(files) {
  const pid = S.project.id, b = busy('Reading plans…'); let order = S.plans.length; const newElevs = [];
  try {
    for (const f of files) {
      const base0 = f.name.replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ');
      const code0 = (/([A-Z]{1,3}[- ]?\d{3,4}[A-Z]?)/.exec(base0) || [])[1] || '';
      const rev = (/rev[\s.-]*([A-Z0-9]+)/i.exec(base0) || [])[1] || '';
      const code = code0 + (rev ? ' Rev ' + rev : '');
      const base = base0.replace(code0, '').replace(/[\s.-]*rev[\s.-]*[A-Z0-9]+$/i, '').replace(/-{2,}/g, ' - ').replace(/(\w)-(\w)/g, '$1 $2').replace(/^[\s-]+|[\s-]+$/g, '').replace(/\s+/g, ' ') || base0;
      const guessLevel = /ground/i.test(base) ? 'Ground' : /first/i.test(base) ? 'First' : /second/i.test(base) ? 'Second' : /roof/i.test(base) ? 'Roof' : /basement/i.test(base) ? 'Basement' : '';
      const guessBlock = (/block[\s-]*([A-Z0-9]+)/i.exec(base) || [])[1] || '';
      let pages = [];
      if (/pdf/.test(f.type) || /\.pdf$/i.test(f.name)) {
        const pdfjs = await import('../lib/pdfjs/pdf.min.mjs'); pdfjs.GlobalWorkerOptions.workerSrc = new URL('../lib/pdfjs/pdf.worker.min.mjs', import.meta.url).href;
        const doc = await pdfjs.getDocument({ data: await f.arrayBuffer() }).promise;
        let want = Array.from({ length: doc.numPages }, (_, i) => i + 1);
        if (doc.numPages > 6) { b.done(); const r = prompt(`${f.name} has ${doc.numPages} pages. Which pages are floor plans? (e.g. 16-19, 22)`, ''); if (!r) continue; want = parsePages(r, doc.numPages); b.set('Reading plans…'); document.getElementById('busy').classList.add('show'); }
        for (const n of want) {
          b.set(`Rendering ${f.name} page ${n}…`); const pg = await doc.getPage(n); const v1 = pg.getViewport({ scale: 1 }); const scale = Math.min(4, 3000 / Math.max(v1.width, v1.height));
          const vp = pg.getViewport({ scale }); const c = document.createElement('canvas'); c.width = Math.round(vp.width); c.height = Math.round(vp.height); const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
          await pg.render({ canvasContext: x, viewport: vp }).promise; let lines = [], grids = [], labels = []; try { lines = await extractPdfLines(pg, pdfjs, v1); } catch (e) { console.warn('lines', e); } try { grids = await extractPdfGrids(pg, v1); labels = await extractPdfLabels(pg, v1); } catch (e) {} pages.push({ data: c.toDataURL('image/jpeg', 0.72), w: c.width, h: c.height, suffix: want.length > 1 ? ' p' + n : '', lines, grids, labels });
        }
      } else { const c = await compressImage(f, 3000, 0.75); pages.push({ data: c.dataUrl, w: c.w, h: c.h, suffix: '' }); }
      for (const pg of pages) {
        const id = uid(), path = `projects/${pid}/plans/${id}.jpg`; b.set('Uploading ' + base + pg.suffix + '…');
        const img = await S.store.putFile(path, dataUrlToBlob(pg.data));
        const isElev = looksLikeElevation(pg.labels, base + pg.suffix);
        // an elevation sheet showing more than one block carries no block of its own
        const titleBlocks = [...new Set((pg.labels || []).filter(l => Faces.isElevTitle(l.t)).flatMap(l => (l.t.match(/block\s*[A-Z0-9](\s*\/\s*[A-Z0-9])*/gi) || []).flatMap(m => m.replace(/block\s*/i, '').split(/\s*\/\s*/))).map(b => b.toUpperCase()))];
        const blockOf = isElev ? (titleBlocks.length === 1 ? titleBlocks[0] : (titleBlocks.length > 1 ? '' : guessBlock)) : guessBlock;
        await S.store.savePlan(pid, { id, name: (base + pg.suffix).slice(0, 60), code, block: blockOf, level: isElev ? '' : guessLevel, w: pg.w, h: pg.h, img, path, order: order++, zones: [], lines: pg.lines || [], grids: pg.grids || [], labels: pg.labels || [], ...(isElev ? { kind: 'elevation', links: [] } : {}) });
        if (isElev) newElevs.push(id);
      }
    }
    b.done(); await X.reloadProject();
    // elevation sheets link themselves to the floor plans from the grid bubbles and level markers they carry
    let linked = 0; for (const id of newElevs) { const ep = S.plans.find(q => q.id === id); if (!ep) continue; try { const r = await autoLinkElevation(ep, { quiet: true }); if (r && r.links.length) linked++; } catch (e) { console.warn('autolink', e); } }
    if (linked) { await X.reloadProject(); toast(`Plans uploaded. ${linked} elevation sheet${linked === 1 ? '' : 's'} linked to the floor plans automatically; open Plans to review the faces.`, 7000); } else toast('Plans uploaded. Check the names, block and level, then Save.'); plansDialog();
  } catch (e) { b.done(); console.error(e); toast('Could not upload the plan: ' + e.message, 6000); }
}
function parsePages(s, max) { const o = []; s.split(/[,\s]+/).forEach(t => { const m = /^(\d+)(?:-(\d+))?$/.exec(t); if (!m) return; for (let i = +m[1]; i <= +(m[2] || m[1]); i++) if (i >= 1 && i <= max) o.push(i); }); return [...new Set(o)]; }

/* ================================================================ room boundaries */
let ZE = null, CLIP = null;   // CLIP: shapes copied for pasting onto another plan
export const zoneActive = () => !!ZE;
// The plan is changing under the editor: offer to save, then re-open the editor on the new plan. Returns false to cancel the change.
export async function zoneSwitch(newPlanId) {
  if (!ZE) return true;
  if (ZE.dirty) { const r = await confirmBox('Save the boundaries on ' + ZE.plan.name + ' before switching plans?', 'Save'); if (r) await save(); }
  ZE.pendingPlan = newPlanId; return true;
}
export async function zoneEditor(PV) {
  if (!S.plans.length) { toast('Upload a plan first'); return plansDialog(); }
  X.setTab('plan');
  const plan = S.plans.find(p => p.id === S.curPlan) || S.plans[0]; if (plan.id !== S.curPlan) await X.showPlan(plan.id);
  if (!ZE) { Nav.open('zones', () => { if (ZE) close(true); }); document.addEventListener('keydown', zoneKeys); }
  $('planPane').classList.add('zeditor');
  // the elevation face lines that sit on this plan show as red dashed guides and corners snap to them
  ZE0guides(PV, plan);
  ZE = { PV, plan, zones: JSON.parse(JSON.stringify(plan.zones || [])), dirty: false, members: null, collapsed: ZE ? ZE.collapsed : false, rect: ZE ? ZE.rect : !!S.local.zoneRect };
  PV.selectZone(null);
  PV.setZones(ZE.zones); PV.setMode('zones');
  Object.assign(PV.o, {
    onDrawn: poly => { PV.setMode('zones');
      if (ZE.faceEdit && ZE.drawKind === 'face') { snap(); const fz = ZE.zones.find(z => z.id === '__face'); fz.poly = poly.map(q => [q[0], q[1]]); ZE.faceEdit.path = fz.poly.map(q => q.slice()); PV.setZones(ZE.zones); PV.selectZone(fz); ZE.dirty = true; panel(); return toast('Line redrawn. Drag its corners to fine-tune, then Save face.', 5000); }
      zoneDetails({ id: uid(), kind: ZE.drawKind, poly, block: plan.block || '', level: plan.level || '' }, true); },
    onZoneSelect: () => panel(), onDraftChange: () => panel(),
    onEditStart: () => snap(),
    onZoneDragStart: z => { ZE.members = z.kind === 'unit' ? membersOf(z).map(m => ({ m, orig: m.poly.map(p => p.slice()) })) : null; },
    onVertexAdded: z => { toast('Corner added. Drag it to fit.', 1800); },
    onVertexSelect: i => { panel(); },
    onMultiChange: ids => { panel(); },
    onGroupMoved: ids => { ZE.dirty = true; const w = ZE.join === false ? 0 : PV.weldGroup(18); if (w) toast(`${w} corner${w === 1 ? '' : 's'} joined to the shapes around it`, 2500); if (ZE.pendingGroup && ids.length && ids.every(id => ZE.pendingGroup.includes(id))) { const g = ZE.pendingGroup; ZE.pendingGroup = null; groupDetails(g, true); } else panel(); },
    onZoneEdit: (z, kind, dx, dy) => { ZE.dirty = true; if (kind === 'z' && ZE.members) ZE.members.forEach(({ m, orig }) => m.poly = orig.map(p => [p[0] + dx, p[1] + dy])); },
  });
  panel();
}
function membersOf(unitZone) { return ZE.zones.filter(z => z !== unitZone && z.kind !== 'unit' && pointInPoly(...centroid(z.poly), unitZone.poly)); }
// Undo / redo for the boundary editor: snapshots of all shapes on this plan before each change (Ctrl+Z, Ctrl+Y).

// ---- keeping units clean: rooms fit inside their unit outline, corners square
function nearestOnPoly(pt, poly, W, H) { let best = null; const px = pt[0] * W, py = pt[1] * H;
  for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length], ax = a[0] * W, ay = a[1] * H, bx = b[0] * W, by = b[1] * H, dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy || 1; const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2)); const x = ax + t * dx, y = ay + t * dy, d = Math.hypot(px - x, py - y); if (!best || d < best.d) best = { d, pt: [x / W, y / H] }; }
  return best; }
// Pull every room, area or item of a unit onto or inside its outline. Corners outside come in to the outline, corners a wall's
// thickness inside it snap onto it. Returns { n, trimmed: [names that reached outside] }.
function fitToUnit(unit, members) {
  const W = ZE.plan.w, H = ZE.plan.h, tol = Math.max(10, 0.008 * W), far = tol * 1.5, rep = { n: 0, trimmed: [] };
  (members || membersOf(unit)).forEach(z => { if (z.kind === 'unit' || z.kind === 'area') return; let out = 0;
    z.poly = z.poly.map(p => { const inside = pointInPoly(p[0], p[1], unit.poly), nr = nearestOnPoly(p, unit.poly, W, H); if (!inside && nr.d > far) out++; if (!inside) { // come in along one axis where possible, so square rooms stay square
        const U = unit.poly, cand = []; for (let i = 0; i < U.length; i++) { const a = U[i], b = U[(i + 1) % U.length];
          if ((a[1] - p[1]) * (b[1] - p[1]) <= 0 && a[1] !== b[1]) { const x = a[0] + (p[1] - a[1]) / (b[1] - a[1]) * (b[0] - a[0]); cand.push({ d: Math.abs(x - p[0]) * W, pt: [x, p[1]] }); }
          if ((a[0] - p[0]) * (b[0] - p[0]) <= 0 && a[0] !== b[0]) { const y = a[1] + (p[0] - a[0]) / (b[0] - a[0]) * (b[1] - a[1]); cand.push({ d: Math.abs(y - p[1]) * H, pt: [p[0], y] }); } }
        cand.sort((x, y) => x.d - y.d); const ax = cand[0] && cand[0].d < nr.d * 2.5 ? cand[0].pt : nr.pt; const c = unit.poly.find(q => Math.hypot((q[0] - ax[0]) * W, (q[1] - ax[1]) * H) < tol); return c ? [c[0], c[1]] : ax; }
      if (nr.d < tol && z.kind === 'room' && !ZE.PV.snapOff) { const c = unit.poly.find(q => Math.hypot((q[0] - nr.pt[0]) * W, (q[1] - nr.pt[1]) * H) < tol); return c ? [c[0], c[1]] : nr.pt; } return p; });
    z.poly = z.poly.filter((p, i, a) => { const q = a[(i + 1) % a.length]; return Math.hypot((p[0] - q[0]) * W, (p[1] - q[1]) * H) > 1; });
    z.unit = unit.unit; z.block = unit.block || z.block; z.level = unit.level || z.level; rep.n++; if (out) rep.trimmed.push(z.name || z.kind); });
  return rep; }
const fitMsg = (unit, rep) => `${rep.n} room${rep.n === 1 ? '' : 's'} fitted to Unit ${unit.unit}` + (rep.trimmed.length ? `. ${rep.trimmed.join(', ')} reached outside the outline and ${rep.trimmed.length === 1 ? 'was' : 'were'} trimmed to it: check ${rep.trimmed.length === 1 ? 'it' : 'them'}.` : '');
// Make nearly-square corners exactly square: edges within about 10 degrees of horizontal or vertical are straightened.
function squareUp(z) { const W = ZE.plan.w, H = ZE.plan.h, P = z.poly, n = P.length, open = z.kind === 'face';
  for (let pass = 0; pass < 3; pass++) for (let i = 0; i < n - (open ? 1 : 0); i++) { const a = P[i], b = P[(i + 1) % n], dx = Math.abs(a[0] - b[0]) * W, dy = Math.abs(a[1] - b[1]) * H; if (dx < 0.18 * dy) { const x = (a[0] + b[0]) / 2; a[0] = b[0] = x; } else if (dy < 0.18 * dx) { const y = (a[1] + b[1]) / 2; a[1] = b[1] = y; } } }
const facesOnPlan = () => !ZE || ZE.faceEdit ? [] : S.plans.filter(q => q.kind === 'elevation').flatMap(ep => ((ep.links || []).map((l, idx) => ({ ep, l, idx }))).filter(x => x.l.planId === ZE.plan.id));
const unitAround = z => ZE.zones.find(u => u.kind === 'unit' && u !== z && pointInPoly(...centroid(z.poly), u.poly));
// The elevation lines drawn on a floor plan: only the faces linked to this plan, and only those whose storey matches it, so the
// lines from the floor above or below do not show through.
const LEVEL_WORDS = ['ground', 'first', 'second', 'third', 'fourth', 'lower', 'upper', 'basement'];
function faceGuides(plan) {
  const lvl = String(plan.level || '').toLowerCase(), has = t => LEVEL_WORDS.find(w => String(t || '').toLowerCase().includes(w));
  const mine = has(lvl);
  return S.plans.filter(q => q.kind === 'elevation').flatMap(q => (q.links || []).filter(l => l.planId === plan.id && l.path && l.path.length > 1)
    .filter(l => { const theirs = has(l.face); return !(mine && theirs && mine !== theirs); })
    .map(l => ({ path: l.path, label: l.face || 'face' })));
}
function ZE0guides(PV, plan) { PV.guides = (ZE && ZE.showGuides === false) ? [] : faceGuides(plan); }
function snap() { if (!ZE) return; ZE.undo = ZE.undo || []; ZE.undo.push(JSON.stringify(ZE.zones)); if (ZE.undo.length > 60) ZE.undo.shift(); ZE.redo = []; }
function restore(json) { const PV = ZE.PV, selId = PV.selZone && PV.selZone.id; ZE.zones = JSON.parse(json); PV.setZones(ZE.zones); PV.selectZone(ZE.zones.find(z => z.id === selId) || null); ZE.dirty = true; panel(); }
function undo() { if (!ZE || !(ZE.undo || []).length) { toast('Nothing to undo'); return; } (ZE.redo = ZE.redo || []).push(JSON.stringify(ZE.zones)); restore(ZE.undo.pop()); }
function redo() { if (!ZE || !(ZE.redo || []).length) return; (ZE.undo = ZE.undo || []).push(JSON.stringify(ZE.zones)); restore(ZE.redo.pop()); }
function zoneKeys(e) {
  if (ZE && (e.ctrlKey || e.metaKey) && !/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) { if (e.key.toLowerCase() === 'z' && !e.shiftKey) { e.preventDefault(); undo(); return; } if (e.key.toLowerCase() === 'y' || (e.key.toLowerCase() === 'z' && e.shiftKey)) { e.preventDefault(); redo(); return; } }
  if (!ZE || $('modal').classList.contains('show') || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
  if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); const PV = ZE.PV; if (ZE.faceEdit) { if (PV.selVertex != null && PV.deleteVertex()) { ZE.dirty = true; panel(); } return; } if (PV.multi && PV.multi.size) { snap(); ZE.zones = ZE.zones.filter(q => !PV.multi.has(q.id)); PV.setMulti([]); PV.setZones(ZE.zones); ZE.dirty = true; panel(); toast('Group deleted. Ctrl+Z to undo.'); return; } if (PV.selVertex != null) { if (PV.deleteVertex()) { ZE.dirty = true; panel(); } } else if (PV.selZone) { snap(); const z = PV.selZone; ZE.zones.splice(ZE.zones.indexOf(z), 1); PV.selectZone(null); PV.setZones(ZE.zones); ZE.dirty = true; panel(); toast('Deleted ' + (z.kind === 'unit' ? 'Unit ' + z.unit + ' outline' : z.name || 'boundary') + '. Ctrl+Z to undo.', 3000); } }
  if (e.key === 'Escape') { const PV = ZE.PV; if (PV.mode === 'draw') { PV.setMode('zones'); panel(); } else if (PV.selVertex != null) { PV.selVertex = null; PV._drawZones(); panel(); } }
}
// Panel icons: simple line drawings in the same colours as the boundaries they make, so the tools are easy to pick out.
const ICON = {
  unit: '<rect x="3" y="4" width="18" height="16" rx="1.5"/>',
  room: '<rect x="3" y="4" width="18" height="16" rx="1.5"/><path d="M3 14h18"/>',
  area: '<rect x="3" y="4" width="18" height="16" rx="1.5" stroke-dasharray="3 2.5"/>',
  item: '<rect x="3" y="4" width="18" height="16" rx="1.5"/><rect x="7.5" y="9" width="9" height="7" rx="1" fill="currentColor" stroke="none"/>',
  select: '<rect x="3" y="4" width="18" height="16" rx="1.5" stroke-dasharray="3 3"/><circle cx="3" cy="4" r="1.8" fill="currentColor" stroke="none"/><circle cx="21" cy="20" r="1.8" fill="currentColor" stroke="none"/>',
  elev: '<path d="M2 16h6l0-5h7v-4h8"/><circle cx="2" cy="16" r="1.6" fill="currentColor" stroke="none"/><circle cx="23" cy="7" r="1.6" fill="currentColor" stroke="none"/>',
  done: '<path d="M4 12.5l5.5 5.5L20 6.5"/>',
  edit: '<path d="M4 20h4l10-10a2.1 2.1 0 0 0-3-3L5 17v3z"/>',
  move: '<path d="M12 3v18M3 12h18M12 3l-2.5 2.5M12 3l2.5 2.5M12 21l-2.5-2.5M12 21l2.5-2.5M3 12l2.5-2.5M3 12l2.5 2.5M21 12l-2.5-2.5M21 12l-2.5 2.5"/>',
  dup: '<rect x="8" y="3" width="13" height="13" rx="1.5"/><path d="M16 19.5A1.5 1.5 0 0 1 14.5 21H4.5A1.5 1.5 0 0 1 3 19.5V8"/>',
  del: '<path d="M4 7h16M9 7V4.5h6V7M6.5 7l1 13h9l1-13"/>',
  fit: '<rect x="3" y="4" width="18" height="16" rx="1.5"/><path d="M8 12h8M8 12l2.5-2.5M8 12l2.5 2.5M16 12l-2.5-2.5M16 12l-2.5 2.5"/>',
  square: '<path d="M6 4v14h14"/><path d="M10 14h4v-4"/>',
  rename: '<path d="M4 20h4l10-10a2.1 2.1 0 0 0-3-3L5 17v3z"/><path d="M14 6l4 4"/>',
  cut: '<path d="M6 4l12 12M18 4L6 16"/><circle cx="6" cy="19" r="2.2"/><circle cx="18" cy="19" r="2.2"/>',
  unlock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V7.5a4 4 0 0 1 7.5-2"/>',
  copyto: '<rect x="3" y="4" width="10" height="10" rx="1.5"/><rect x="11" y="10" width="10" height="10" rx="1.5"/>'
};
const ico = (n, col) => `<svg class="zic" viewBox="0 0 24 24" fill="none" stroke="${col || 'currentColor'}" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round">${ICON[n]}</svg>`;
const COL = { unit: '#0057ff', room: '#0f9d8c', area: '#8a5cd1', item: '#e07b2a', elev: '#d64545' };
// The elevation lines sit where they do on a compass: north at the top, east to the right, south at the bottom, west to the left.
// The rose in the middle shows which way north runs on this sheet, which is not always up.
// Fill the other units from one finished unit. Pick the finished unit, tick the units to fill (on this plan and the other floor
// plans), and the app does the rest: it works out which way round each unit is, lines the rooms up against the walls on the
// drawing, lines each fixture up on its own lines, and shows the result for a yes or no.
let FILL_BACKUP = null;
async function copyUnitInto(src) {
  const members = membersOf(src); if (!members.length) return toast('Draw the rooms and items in this unit first, then fill the others from it', 5000);
  if (ZE.dirty) await save();
  const srcPlan = ZE.plan, floors = S.plans.filter(p => p.kind !== 'elevation' && (p.zones || []).some(z => z.kind === 'unit'));
  const inside = (z, u) => AF.inPoly(AF.cen(z.poly), u.poly);
  const groups = floors.map(p => ({ p, units: p.zones.filter(z => z.kind === 'unit' && !(p.id === srcPlan.id && z.id === src.id)).map(u => ({ u, n: p.zones.filter(z => z.kind !== 'unit' && z.kind !== 'area' && inside(z, u)).length })).sort((a, b) => String(a.u.unit).localeCompare(String(b.u.unit), undefined, { numeric: true })) })).filter(g => g.units.length);
  if (!groups.length) return toast('Draw the other unit outlines first (just the outline of each unit), then fill them from this one', 6000);
  const flat = groups.flatMap(g => g.units.map(t => ({ ...t, p: g.p }))), empty = flat.filter(t => !t.n).length;
  modal(`<h2>Fill other units from Unit ${esc(src.unit || '')}</h2>
    <p>Unit ${esc(src.unit || '')} has ${members.filter(m => m.kind !== 'item').length} rooms and ${members.filter(m => m.kind === 'item').length} items. Tick the units that are the same type. Each one is worked out for you: which way round it is, lined up against the walls on the drawing, and every fixture placed on its own lines.</p>
    <div class="cuList">${groups.map(g => `<div class="cuPlan">${esc(g.p.name)}</div>` + g.units.map(t => { const i = flat.findIndex(f => f.u === t.u); return `<label class="opt cuRow"><input type="checkbox" data-cu="${i}" ${t.n ? '' : 'checked'}> <span><b>Unit ${esc(t.u.unit || '?')}</b> ${t.n ? `<span class="muted small">has ${t.n} rooms and items already, they will be replaced</span>` : '<span class="muted small">empty</span>'}</span></label>`; }).join('')).join('')}</div>
    <div class="act"><button id="cuX">Cancel</button><button id="cuEmpty">Tick the ${empty} empty ones</button><button id="cuAll">Tick all</button><button class="go" id="cuGo">Fill the ticked units</button></div>`, false);
  $('cuX').onclick = closeModal;
  $('cuEmpty').onclick = () => document.querySelectorAll('[data-cu]').forEach((c, i) => c.checked = !flat[i].n);
  $('cuAll').onclick = () => document.querySelectorAll('[data-cu]').forEach(c => c.checked = true);
  $('cuGo').onclick = async () => {
    const pick = [...document.querySelectorAll('[data-cu]')].filter(c => c.checked).map(c => flat[+c.dataset.cu]); if (!pick.length) return toast('Tick at least one unit');
    closeModal(); const b = busy('Reading the drawings…'); const results = [];
    try {
      const maps = {}, tw = Math.max(...src.poly.map(q => q[0])) - Math.min(...src.poly.map(q => q[0]));
      for (const t of pick) {
        if (!maps[t.p.id]) { b.set && b.set(`Reading ${t.p.name}…`); const im = await loadImage(await S.store.resolveUrl(t.p.img)); maps[t.p.id] = AF.distanceMap(im, t.p.w, t.p.h); await new Promise(r => setTimeout(r, 10)); }
        b.set && b.set(`Fitting Unit ${t.u.unit}…`);
        // true size: the template keeps its size in pixels unless the two outlines clearly differ in width
        const gw = Math.max(...t.u.poly.map(q => q[0])) - Math.min(...t.u.poly.map(q => q[0])), r = (gw * t.p.w) / (tw * srcPlan.w), kpx = Math.abs(r - 1) < 0.04 ? 1 : r;
        const fit = AF.fitUnit(maps[t.p.id], src.poly, members, t.u.poly, { scale: srcPlan.w / t.p.w * kpx, aspect: (srcPlan.h / t.p.h) / (srcPlan.w / t.p.w) });
        results.push({ ...t, fit }); await new Promise(r => setTimeout(r, 0));
      }
    } catch (e) { b.done(); console.error(e); return toast('Could not read the drawing: ' + e.message, 7000); }
    b.done();
    // a poor wall fit holds a unit back until it is ticked; smaller things are notes and the unit is still filled
    const flag = r => [r.fit.score > 2.5 && 'walls do not line up well: is this unit the same type?'].filter(Boolean);
    const note = r => [r.fit.outside > 9 && `a room corner sits ${Math.round(r.fit.outside)} px outside the outline`, r.fit.itemsAfter > 1.6 && 'check the fixtures'].filter(Boolean);
    const bad = results.filter(r => flag(r).length).length;
    modal(`<h2>${results.length} unit${results.length === 1 ? '' : 's'} fitted${bad ? `, ${bad} held back to check` : ''}</h2>
      <p>Each unit was lined up against its own drawing. "Fit" is how far the room lines sit from the drawn walls on average, in pixels: under 2 is a good fit.</p>
      <div class="cuList"><table class="t"><tr><th>Plan</th><th>Unit</th><th>Placed</th><th>Fit</th><th>Fixtures</th><th></th></tr>${results.map((r, i) => `<tr class="${flag(r).length ? 'afbad' : ''}"><td>${esc(r.p.name)}</td><td><b>${esc(r.u.unit || '?')}</b></td><td>${AF.TURN_LABEL[r.fit.turn]}</td><td>${r.fit.score.toFixed(1)} px</td><td>${r.fit.itemsAfter.toFixed(1)} px</td><td>${flag(r).length ? '<label class="opt"><input type="checkbox" data-afk="' + i + '"> <span class="small">' + esc(flag(r).join('; ')) + '. Tick to fill anyway</span></label>' : (note(r).length ? '<span class="small afnote">✓ ' + esc(note(r).join('; ')) + '</span>' : '✓')}</td></tr>`).join('')}</table></div>
      <div class="act"><button id="afX">Cancel, change nothing</button><button class="go" id="afGo">Apply</button></div>`, true);
    $('afX').onclick = closeModal;
    $('afGo').onclick = async () => {
      const keep = results.filter((r, i) => !flag(r).length || (document.querySelector(`[data-afk="${i}"]`) || {}).checked); if (!keep.length) return toast('Nothing ticked to apply');
      const b2 = busy('Saving…'); FILL_BACKUP = {}; const byPlan = {}; keep.forEach(r => (byPlan[r.p.id] = byPlan[r.p.id] || []).push(r));
      try { for (const [pid, rs] of Object.entries(byPlan)) { const p = S.plans.find(q => q.id === pid); FILL_BACKUP[pid] = JSON.parse(JSON.stringify(p.zones || []));
          let zones = (p.zones || []).filter(z => z.kind === 'unit' || z.kind === 'area' || !rs.some(r => inside(z, r.u)));
          rs.forEach(r => r.fit.zones.forEach(z => zones.push({ id: uid(), kind: z.kind, name: z.name, ...(z.room ? { room: z.room } : {}), unit: r.u.unit || '', block: r.u.block || p.block || '', level: r.u.level || p.level || '', poly: z.poly })));
          await S.store.savePlan(S.project.id, { ...p, zones }); }
        closeModal(); const cur = srcPlan.id; ZE.dirty = false; await close(true); await X.reloadProject(); await X.showPlan(cur); await zoneEditor(X.PV); b2.done();
        toast(`${keep.length} unit${keep.length === 1 ? '' : 's'} filled from Unit ${src.unit || ''}. "Undo the last fill" in the panel puts them back.`, 8000);
      } catch (e) { b2.done(); toast('Stopped: ' + e.message, 7000); }
    };
  };
}
async function undoFill() { if (!FILL_BACKUP) return; const b = busy('Putting the boundaries back…'); try { for (const [pid, zones] of Object.entries(FILL_BACKUP)) { const p = S.plans.find(q => q.id === pid); if (p) await S.store.savePlan(S.project.id, { ...p, zones }); } FILL_BACKUP = null; const cur = ZE.plan.id; ZE.dirty = false; await close(true); await X.reloadProject(); await X.showPlan(cur); await zoneEditor(X.PV); toast('The last fill has been undone'); } finally { b.done(); } }
function compassTiles(fg) {
  const cell = { top: [], bottom: [], left: [], right: [], none: [] };
  const ring = ['top', 'right', 'bottom', 'left'], order = { north: 0, east: 1, south: 2, west: 3 };
  // which way north points on the drawings: the project's own setting, else worked out from the faces already linked
  const guess = (() => { const n = fg.find(f => /north/i.test(f.l.face || '')); return n && ring.includes(n.l.side) ? n.l.side : null; })();
  const north = (S.project && S.project.north) || guess || 'top', rot = ring.indexOf(north); if (ZE) ZE.northShown = north;
  fg.forEach((f, i) => { const d = (/(north|south|east|west)/i.exec(f.l.face || '') || [])[1];
    cell[d ? ring[(order[d.toLowerCase()] + rot) % 4] : (ring.includes(f.l.side) ? f.l.side : 'none')].push({ f, i }); });
  const btn = ({ f, i }) => `<button class="ztile te" data-fe2="${i}" title="${esc(f.ep.name)}">${ico('elev', COL.elev)}<span>${esc(f.l.face || 'face')}</span></button>`;
  const deg = rot * 90;
  const rose = `<button class="zrose" id="zRose" title="North points ${north === 'top' ? 'up' : north === 'right' ? 'right' : north === 'bottom' ? 'down' : 'left'} on these drawings. Tap to turn it a quarter turn."><span style="transform:rotate(${deg}deg)">↑</span><b>N</b></button>`;
  return `<div class="zcompass">
    <div class="cc ct">${cell.top.map(btn).join('')}</div>
    <div class="cc cl">${cell.left.map(btn).join('')}</div><div class="cc cm">${rose}</div><div class="cc cr">${cell.right.map(btn).join('')}</div>
    <div class="cc cb">${cell.bottom.map(btn).join('')}</div>
  </div>${cell.none.length ? `<div class="ztiles">${cell.none.map(btn).join('')}</div>` : ''}`;
}
function panel() {
  const el = $('zonePanel'), PV = ZE.PV, z = PV.selZone, drawing = PV.mode === 'draw';
  if (ZE.faceEdit) return facePanel();
  const kindName = { unit: 'Unit outline', room: 'Room', area: 'Common area', item: 'Item (fixture or fitting)' };
  if (ZE.pendingPlan && ZE.pendingPlan !== ZE.plan.id) { ZE.pendingPlan = null; return zoneEditor(PV); }
  el.classList.toggle('collapsed', !!ZE.collapsed);
  el.innerHTML = `<div class="zhead"><h3>Room boundaries: ${esc(ZE.plan.name)}</h3><button id="zMin" title="${ZE.collapsed ? 'Expand' : 'Minimise'}">${ZE.collapsed ? '▴' : '▾'}</button><button id="zDone" class="go">Done</button></div><div class="zbody">
  <label class="f">Plan<select id="zPlan">${S.plans.map(p => `<option value="${esc(p.id)}" ${p.id === ZE.plan.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></label>
  ${drawing ? `<div class="zsel"><b>Drawing a ${kindName[ZE.drawKind].toLowerCase()}${ZE.rect ? ' (rectangle)' : ''}</b><p class="hint">${ZE.rect ? 'Tap two opposite corners. Tapping near an existing corner or line snaps to it.' : 'Tap each corner in turn. Tapping near an existing corner or line snaps to it and joins the two, so they move together later. Tap the first point (white) or press Finish to close.'}</p>
     <div class="zb">${ZE.rect ? '' : `<button id="zUndo">↶ Undo last point</button><button class="go" id="zFin" ${(PV.draft || []).length < 3 ? 'disabled' : ''}>Finish</button>`}<button id="zCan">Cancel</button></div></div>` : `
  <p class="hint">Unit outlines first, then the rooms inside them. Tap a shape to reshape it: drag a corner, drag a wall to slide it, or tap a wall to add a corner.</p>
  <div class="zlab">Drawing aids</div><div class="zb opts"><label class="opt" style="margin-right:8px"><input type="checkbox" id="zRect" ${ZE.rect ? 'checked' : ''}> <span>Rectangles (two taps)</span></label><label class="opt"><input type="checkbox" id="zOrtho" ${ZE.ortho ? 'checked' : ''}> <span>Right angles</span></label><label class="opt" title="Corners that sit on top of each other move together, and a dropped group joins onto what is around it"><input type="checkbox" id="zJoin" ${ZE.join === false ? '' : 'checked'}> <span>Join to neighbours</span></label><label class="opt" title="Taps and corners jump onto the walls on the drawing and onto other boundaries. Hold Alt to turn it off for one move."><input type="checkbox" id="zSnap" ${PV.snapOff ? '' : 'checked'}> <span>Snap to walls</span></label></div>
  <div class="zlab">Draw</div>
  <div class="ztiles"><button class="ztile tu" id="zU">${ico('unit', COL.unit)}<span>Unit outline</span></button><button class="ztile tr" id="zR">${ico('room', COL.room)}<span>Room</span></button><button class="ztile ta" id="zA">${ico('area', COL.area)}<span>Common area</span></button><button class="ztile ti" id="zI">${ico('item', COL.item)}<span>Item</span><small>kitchen, WC, vanity</small></button></div>
  <div class="ztiles one"><button class="ztile ts ${PV.marquee ? 'on' : ''}" id="zMulti">${ico('select')}<span>${PV.marquee ? 'Selecting several: tap shapes or drag a box' : 'Select several…'}</span></button></div>
  ${ZE.pendingGroup && PV.multi && PV.multi.size ? `<div class="zsteps"><b>Placing a copy</b><ol><li>Drag the orange copy over the next apartment.</li><li>Drop it on that unit's outline: it stretches into it and joins up.</li><li>Check the unit number in the window that opens, then Apply.</li></ol></div>` : ''}
  ${(PV.multi && PV.multi.size) ? `<div class="zsel"><b>${PV.multi.size} shapes selected</b><p class="hint">Drag any selected shape to move the group, or drag a blue handle on the box around it to stretch the whole set, walls and rooms together. On drop it joins onto what is around it.</p>
     <div class="zb"><button class="go" id="zgFit" title="Stretch the selection so its outline sits exactly on the unit outline underneath it">⤢ Stretch onto the unit underneath</button></div>
     <div class="zb"><button id="zgWeld" title="Move every corner of the selection that is close to a neighbouring boundary onto it, so no slivers are left">🔗 Connect to neighbours</button><button class="go" id="zgCopy">⧉ Copy group</button><button id="zgClip">📋 Copy to another plan</button><button id="zgMirH">⇄ Mirror east-west</button><button id="zgMirV">⇅ Mirror north-south</button></div>
     <div class="zb"><button id="zgUnit">✎ Rename: unit number, block, level…</button><button class="warn" id="zgDel">🗑 Delete group</button><button class="go" id="zgClear">✓ Done selecting (back to editing)</button></div></div>` : ''}
  ${z ? `<div class="zsel"><b>${esc(z.kind === 'unit' ? 'Unit ' + (z.unit || '?') : z.name || '(no name)')}</b> <span class="muted small">${esc(kindName[z.kind] || '')}${z.kind !== 'unit' && z.unit ? ', unit ' + esc(z.unit) : ''}</span>
     <p class="hint">Drag a red dot to move that corner; tap a dot to select it${PV.selVertex != null ? ' (corner selected: press Delete or the button below)' : ''}. Tap an edge to add a corner. Corners shared with neighbouring rooms move together.</p>${PV.selVertex != null ? `<div class="zacts two"><button class="zact warn" id="zDelV">${ico('cut', '#b3261e')}<span>Delete corner</span></button><button class="zact" id="zFreeV" title="Stop this corner being tied to the shapes around it">${ico('unlock')}<span>Disconnect</span></button></div>` : ''}
     ${z.kind === 'unit' ? `<div class="zb"><button class="go big" id="zCopyU">${ico('copyto', COL.unit)} Fill the other units from this one…</button></div>` : ''}
     <div class="zacts">
       ${z.kind === 'unit' ? `<button class="zact" id="zFit">${ico('fit')}<span>Fit rooms in</span></button>` : (z.kind !== 'area' ? `<button class="zact" id="zFit1">${ico('fit')}<span>Fit to unit</span></button>` : '')}
       <button class="zact" id="zSq">${ico('square')}<span>Square up</span></button>
       <button class="zact" id="zEd">${ico('edit')}<span>Details</span></button>
       <button class="zact ${PV.moveZone ? 'on' : ''}" id="zMv">${ico('move')}<span>${PV.moveZone ? 'Moving' : 'Move'}</span></button>
       ${z.kind === 'unit' ? `<button class="zact" id="zRenU">${ico('rename')}<span>Rename unit</span></button><button class="zact" id="zCopyDrag">${ico('dup')}<span>Copy &amp; drag</span></button>` : `<button class="zact" id="zDup">${ico('dup')}<span>Duplicate</span></button>`}
       <button class="zact warn" id="zDel">${ico('del', '#b3261e')}<span>Delete</span></button>
     </div></div>` : '<p class="hint">Tap a shape to select it.</p>'}`}
  ${(PV.hideKinds && PV.hideKinds.size) ? `<div class="zwarn">${[...PV.hideKinds].map(k => ({ unit: 'Units', room: 'Rooms', area: 'Common areas', item: 'Items' })[k]).join(', ')} are hidden, so they cannot be tapped. <button id="zShowAll">Show everything</button></div>` : ''}
  <div class="zlab">Show</div><div class="zb layers">${['unit', 'room', 'area', 'item'].map(k => `<label class="opt"><input type="checkbox" data-layer="${k}" ${(PV.hideKinds || new Set()).has(k) ? '' : 'checked'}> <span>${{ unit: 'Units', room: 'Rooms', area: 'Common areas', item: 'Items' }[k]}</span></label>`).join('')}${faceGuides(ZE.plan).length ? `<label class="opt" title="The red dashed lines showing where the elevations sit on this plan"><input type="checkbox" id="zShowG" ${ZE.showGuides === false ? '' : 'checked'}> <span>Elevation lines</span></label>` : ''}</div>
  <select id="zPick" style="width:100%;margin:4px 0"><option value="">Select a boundary by name…</option>${[...ZE.zones].sort((a, b) => (a.kind === 'unit' ? 'Unit ' + a.unit : (a.unit ? 'Unit ' + a.unit + ' › ' : '') + (a.name || '')).localeCompare(b.kind === 'unit' ? 'Unit ' + b.unit : (b.unit ? 'Unit ' + b.unit + ' › ' : '') + (b.name || ''), undefined, { numeric: true })).map(q => `<option value="${esc(q.id)}" ${z && z.id === q.id ? 'selected' : ''}>${esc(q.kind === 'unit' ? 'Unit ' + (q.unit || '?') + ' (outline)' : (q.unit ? 'Unit ' + q.unit + ' › ' : '') + (q.name || '(no name)'))}</option>`).join('')}</select>
  ${facesOnPlan().length ? `<div class="zlab">Elevation lines on this plan</div>${compassTiles(facesOnPlan())}` : ''}
  ${FILL_BACKUP ? `<div class="zb"><button id="zUndoFill">↶ Undo the last fill</button></div>` : ''}
  ${CLIP && CLIP.n ? `<div class="zb"><button class="go" id="zPaste">📋 Paste ${CLIP.n} shapes from ${esc(CLIP.from)}</button><button id="zPasteX">Forget copy</button></div>` : ''}
  <p class="muted small">${ZE.zones.filter(q => q.kind === 'unit').length} units, ${ZE.zones.filter(q => q.kind === 'room').length} rooms, ${ZE.zones.filter(q => q.kind === 'area').length} common areas on this plan${ZE.dirty ? ' · <b>unsaved changes</b>' : ''}</p>
  <div class="zb"><button id="zUndo2" ${(ZE.undo || []).length ? '' : 'disabled'}>↶ Undo</button><button id="zRedo2" ${(ZE.redo || []).length ? '' : 'disabled'}>↷ Redo</button></div>
  <div class="zb"><button class="go" id="zSave">Save boundaries</button><button id="zClose">Close without saving</button></div></div>`;
  el.classList.add('show');
  const on = (id, fn) => { if ($(id)) $(id).onclick = fn; };
  on('zMin', () => { ZE.collapsed = !ZE.collapsed; panel(); });
  el.querySelectorAll('[data-layer]').forEach(cb => cb.onchange = () => { PV.hideKinds = PV.hideKinds || new Set(); cb.checked ? PV.hideKinds.delete(cb.dataset.layer) : PV.hideKinds.add(cb.dataset.layer); if (PV.selZone && PV.hideKinds.has(PV.selZone.kind)) PV.selectZone(null); PV._drawZones(); panel(); });
  if ($('zPick')) $('zPick').onchange = e => { const q = ZE.zones.find(x => x.id === e.target.value); if (q) { PV.setMode('zones'); PV.selectZone(q); panel(); } };
  on('zDone', async () => { if (ZE.dirty) await save(); close(); });
  if ($('zRect')) $('zRect').onchange = e => { ZE.rect = e.target.checked; S.local.zoneRect = ZE.rect; saveLocal(); };
  if ($('zSnap')) $('zSnap').onchange = e => { PV.snapOff = !e.target.checked; S.local.zoneSnapOff = PV.snapOff; saveLocal(); };
  if (PV.snapOff == null) PV.snapOff = !!S.local.zoneSnapOff; if ($('zSnap')) $('zSnap').checked = !PV.snapOff;
  if ($('zShowG')) $('zShowG').onchange = e => { ZE.showGuides = e.target.checked; ZE0guides(PV, ZE.plan); PV._drawZones(); };
  if ($('zJoin')) $('zJoin').onchange = e => { ZE.join = e.target.checked; PV.join = ZE.join; S.local.zoneJoin = ZE.join; saveLocal(); };
  if (ZE.join == null) ZE.join = S.local.zoneJoin !== false; PV.join = ZE.join; if ($('zJoin')) $('zJoin').checked = ZE.join;
  if ($('zOrtho')) $('zOrtho').onchange = e => { ZE.ortho = e.target.checked; PV.ortho = ZE.ortho; S.local.zoneOrtho = ZE.ortho; saveLocal(); };
  if (ZE.ortho == null) ZE.ortho = S.local.zoneOrtho !== false; PV.ortho = ZE.ortho; if ($('zOrtho')) $('zOrtho').checked = ZE.ortho;
  on('zRose', async () => { const ring = ['top', 'right', 'bottom', 'left']; const cur = (ZE && ZE.northShown) || (S.project && S.project.north) || ring[0];
    const next = ring[(ring.indexOf(cur) + 1) % 4]; S.project.north = next; panel();
    try { await S.store.updateProject(S.project.id, { north: next }); } catch (e) {}
    toast(`North points ${{ top: 'up', right: 'right', bottom: 'down', left: 'left' }[next]} on this project's drawings`, 3000); });
  document.querySelectorAll('[data-fe2]').forEach(bt => bt.onclick = async () => { const f = facesOnPlan()[+bt.dataset.fe2]; if (ZE.dirty) await save(); await editFace(f.ep, f.idx, 'line', 'plan'); });
  on('zCopyU', () => { const u = PV.selZone; if (u && u.kind === 'unit') copyUnitInto(u); });
  on('zCopyDrag', () => { const u = PV.selZone; if (!u || u.kind !== 'unit') return; snap();
    const group = [u, ...membersOf(u)], copies = []; ZE.zones.forEach(q => { if (group.includes(q)) copies.push(copyZone(q, 0.015, 0.015, null)); });
    copies.forEach(c => { c._srcUnit = c.unit; ZE.zones.push(c); }); ZE.pendingGroup = copies.map(c => c.id);
    PV.selectZone(null); PV.marquee = false; PV.setZones(ZE.zones); PV.setMulti(ZE.pendingGroup); ZE.dirty = true; panel();
    toast('Step 1 of 3 done: the copy is made. Now drag it over the next apartment and drop it on that unit outline.', 7000); });
  on('zUndoFill', undoFill);
  on('zFreeV', () => { snap(); const n = PV.disconnectCorner(); if (!n) return toast('This corner is not tied to anything, or the neighbouring shapes need it', 4000); ZE.dirty = true; panel(); toast(`Disconnected from ${n} neighbouring corner${n === 1 ? '' : 's'}`, 3000); });
  on('zFit', () => { const u = PV.selZone; if (!u) return; snap(); squareUp(u); const rep = fitToUnit(u); PV.setZones(ZE.zones); PV.selectZone(u); ZE.dirty = true; panel(); toast(rep.n ? fitMsg(u, rep) : 'No rooms sit inside this outline yet', 6000); });
  on('zFit1', () => { const r = PV.selZone, u = r && unitAround(r); if (!u) return toast('This shape is not inside a unit outline. Draw or move the unit outline around it first.', 5000); snap(); const rep = fitToUnit(u, [r]); PV.setZones(ZE.zones); PV.selectZone(r); ZE.dirty = true; panel(); toast(fitMsg(u, rep), 5000); });
  on('zSq', () => { const q = PV.selZone; if (!q) return; snap(); squareUp(q); PV.setZones(ZE.zones); PV.selectZone(q); ZE.dirty = true; panel(); toast('Corners squared', 2000); });
  on('zU', () => draw('unit'));
  on('zRenU', () => { const z = PV.selZone; if (!z) return; groupDetails([z, ...membersOf(z)].map(q => q.id)); });
  on('zI', () => draw('item')); on('zR', () => draw('room')); on('zA', () => draw('area'));
  on('zUndo', () => { PV.undoPoint(); panel(); }); on('zFin', () => PV.finishDraw()); on('zCan', () => { PV.setMode('zones'); panel(); });
  on('zEd', () => zoneDetails(z, false)); on('zMv', () => { PV.moveZone = !PV.moveZone; panel(); });
  on('zUndo2', undo); on('zRedo2', redo);
  on('zMulti', () => { PV.marquee = !PV.marquee; if (!PV.marquee) PV.setMulti([]); PV.setMode('zones'); PV.selectZone(null); panel(); if (PV.marquee) toast('Tap shapes to select them, or drag a box around them on empty plan. Tap again to deselect.', 4000); });
  on('zShowAll', () => { PV.hideKinds = new Set(); PV._drawZones(); panel(); });
  on('zgClear', () => { PV.setMulti([]); PV.marquee = false; panel(); toast('Back to editing: tap any shape to move its corners', 3000); });
  on('zgDel', async () => { if (!(await confirmBox(`Delete ${PV.multi.size} shapes?`, 'Delete'))) return; snap(); ZE.zones = ZE.zones.filter(q => !PV.multi.has(q.id)); PV.setMulti([]); PV.setZones(ZE.zones); ZE.dirty = true; panel(); });
  on('zgCopy', () => { snap(); const ids = [...PV.multi], copies = []; ZE.zones.forEach(q => { if (ids.includes(q.id)) copies.push(copyZone(q, 0.015, 0.015, null)); });   // array order kept, so layers stay in order
    copies.forEach(c => { c._srcUnit = c.unit; ZE.zones.push(c); }); ZE.pendingGroup = copies.map(c => c.id); PV.setZones(ZE.zones); PV.setMulti(ZE.pendingGroup); ZE.dirty = true; panel(); toast('Copy made. Drag it into place; when you drop it you will be asked for the unit number.', 5000); });
  on('zgFit', () => {
    const sel = ZE.zones.filter(q => PV.multi.has(q.id)); const bb = PV.groupBox(); if (!bb) return;
    const c = [(bb.x0 + bb.x1) / 2, (bb.y0 + bb.y1) / 2];
    // the unit outline under the middle of the selection, excluding the ones being moved
    const target = ZE.zones.filter(q => q.kind === 'unit' && !PV.multi.has(q.id) && q.poly && q.poly.length > 2 && pointInPoly(c[0], c[1], q.poly)).sort((a, b) => polyArea(a.poly) - polyArea(b.poly))[0];
    if (!target) return toast('Drop the group over the unit outline you want it to fit, then press this again', 5000);
    const xs = target.poly.map(p => p[0]), ys = target.poly.map(p => p[1]), t = { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
    snap();
    const sx = (t.x1 - t.x0) / ((bb.x1 - bb.x0) || 1), sy = (t.y1 - t.y0) / ((bb.y1 - bb.y0) || 1);
    sel.forEach(z => { z.poly = z.poly.map(p => [t.x0 + (p[0] - bb.x0) * sx, t.y0 + (p[1] - bb.y0) * sy]); z.unit = target.unit || z.unit; z.block = target.block || z.block; z.level = target.level || z.level; });
    // the copied outline now sits exactly on the existing one, so the old one is no longer needed
    const dupe = sel.find(z => z.kind === 'unit');
    if (dupe) ZE.zones = ZE.zones.filter(z => z !== target);
    PV.setZones(ZE.zones); PV.setMulti(sel.map(z => z.id)); if (ZE.join !== false) PV.weldGroup(18); ZE.dirty = true; panel();
    toast(`Stretched onto Unit ${target.unit || ''}${dupe ? ' and replaced its outline' : ''}. Check the rooms, then Save boundaries.`, 6000);
  });
  on('zgWeld', () => { snap(); const n = PV.weldGroup(34); if (!n) return toast('Nothing close enough to join to. Move the group nearer first.', 4000); ZE.dirty = true; panel(); toast(`${n} corner${n === 1 ? '' : 's'} joined to the shapes around it`, 3500); });
  on('zgClip', () => { const ids = [...PV.multi]; const zs = ZE.zones.filter(q => ids.includes(q.id)); if (!zs.length) return; CLIP = { n: zs.length, from: ZE.plan.name, w: ZE.plan.w, h: ZE.plan.h, zones: JSON.parse(JSON.stringify(zs)) }; toast(`${zs.length} shapes copied. Switch to the other plan (Plan list above) and press Paste.`, 5000); panel(); });
  on('zPaste', () => { if (!CLIP) return; snap(); const sx = (CLIP.w / CLIP.h) / (ZE.plan.w / ZE.plan.h); const copies = CLIP.zones.map(z => { const c = copyZone(z, 0, 0, null); if (Math.abs(sx - 1) > 0.01) c.poly = c.poly.map(p => [p[0], p[1]]); c.block = ZE.plan.block || c.block; c.level = ZE.plan.level || c.level; c._srcUnit = c.unit; return c; });
    copies.forEach(c => ZE.zones.push(c)); ZE.pendingGroup = copies.map(c => c.id); PV.setZones(ZE.zones); PV.setMulti(ZE.pendingGroup); ZE.dirty = true; panel(); toast('Pasted at the same position. Drag the group into place; on drop you will be asked for the unit number.', 6000); });
  on('zPasteX', () => { CLIP = null; panel(); });
  const mirror = axis => { snap(); const zs = ZE.zones.filter(q => PV.multi.has(q.id)); const xs = zs.flatMap(q => q.poly.map(p => p[0])), ys = zs.flatMap(q => q.poly.map(p => p[1])); const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2;
    zs.forEach(q => { q.poly = q.poly.map(p => axis === 'h' ? [2 * cx - p[0], p[1]] : [p[0], 2 * cy - p[1]]).reverse(); }); PV.setZones(ZE.zones); PV.setMulti([...PV.multi]); ZE.dirty = true; };
  on('zgMirH', () => mirror('h')); on('zgMirV', () => mirror('v'));
  on('zgUnit', () => groupDetails([...PV.multi]));
  on('zDelV', () => { if (!PV.deleteVertex()) toast('A shape needs at least three corners'); else { ZE.dirty = true; panel(); } });
  on('zDel', async () => { if (!(await confirmBox('Delete this boundary?', 'Delete'))) return; snap(); ZE.zones.splice(ZE.zones.indexOf(z), 1); PV.selectZone(null); PV.setZones(ZE.zones); ZE.dirty = true; panel(); });
  on('zDup', () => { snap(); const c = copyZone(z, 0.02, 0.02, null); ZE.zones.push(c); after(c); });
  on('zDupU', () => { snap(); const nu = nextUnit(z.unit); const dx = Math.min(0.05, (Math.max(...z.poly.map(p => p[0])) - Math.min(...z.poly.map(p => p[0]))) * 1.05); const mem = membersOf(z); const cu = copyZone(z, dx, 0, nu); ZE.zones.push(cu); mem.forEach(m => ZE.zones.push(copyZone(m, dx, 0, m.unit ? nu : null))); after(cu, true); toast(`Copied as Unit ${nu}. Drag it into place (Move is on).`, 4000); });
  on('zSave', save); on('zClose', close);
  $('zPlan').onchange = async e => { await X.showPlan(e.target.value); };
  function after(c, move) { PV.setZones(ZE.zones); PV.selectZone(c); PV.moveZone = !!move; ZE.dirty = true; panel(); }
}
function draw(kind) { ZE.drawKind = kind; ZE.PV.selectZone(null); ZE.PV.startDraw('', ZE.rect); panel(); }
// After a copied group is dropped (or on demand): set the unit number, block and level for every shape in the group.
// Fit a selection onto the unit outline it has been dropped on: the existing outline is the frame, and the copied rooms and
// items are stretched into it. Returns the unit it was fitted to, or null when it is not sitting on one.
function fitGroupToOutline(ids) {
  const PV = ZE.PV, sel = ZE.zones.filter(q => ids.includes(q.id)); if (!sel.length) return null;
  const bb = sel.reduce((b, z) => { z.poly.forEach(p => { b.x0 = Math.min(b.x0, p[0]); b.y0 = Math.min(b.y0, p[1]); b.x1 = Math.max(b.x1, p[0]); b.y1 = Math.max(b.y1, p[1]); }); return b; }, { x0: 9, y0: 9, x1: -9, y1: -9 });
  const c = [(bb.x0 + bb.x1) / 2, (bb.y0 + bb.y1) / 2];
  const target = ZE.zones.filter(q => q.kind === 'unit' && !ids.includes(q.id) && q.poly && q.poly.length > 2 && pointInPoly(c[0], c[1], q.poly)).sort((a, b) => polyArea(a.poly) - polyArea(b.poly))[0];
  if (!target) return null;
  const xs = target.poly.map(p => p[0]), ys = target.poly.map(p => p[1]), t = { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
  const sx = (t.x1 - t.x0) / ((bb.x1 - bb.x0) || 1), sy = (t.y1 - t.y0) / ((bb.y1 - bb.y0) || 1);
  sel.forEach(z => { z.poly = z.poly.map(p => [t.x0 + (p[0] - bb.x0) * sx, t.y0 + (p[1] - bb.y0) * sy]); z.unit = target.unit || z.unit; z.block = target.block || z.block; z.level = target.level || z.level; });
  if (sel.some(z => z.kind === 'unit')) ZE.zones = ZE.zones.filter(z => z !== target);   // the copied outline now sits exactly on it
  PV.setZones(ZE.zones); PV.setMulti(sel.map(z => z.id)); if (ZE.join !== false) PV.weldGroup(14); ZE.dirty = true;
  return target;
}
function groupDetails(ids, isDrop) {
  const PV = ZE.PV; let zs = ZE.zones.filter(q => ids.includes(q.id)); if (!zs.length) return;
  // dropped on top of an existing unit outline: that outline is the frame, and the copy is stretched into it straight away
  let fitted = null;
  if (isDrop && zs.filter(q => q.kind === 'unit').length <= 1) { fitted = fitGroupToOutline(ids); zs = ZE.zones.filter(q => ids.includes(q.id)); }
  const outlines = zs.filter(q => q.kind === 'unit');
  if (outlines.length >= 2) {   // a whole floor (or several units) at once: renumber in order, or leave for renaming one by one
    const first = outlines.map(q => parseInt(String(q.unit || '').replace(/\D/g, ''), 10)).filter(n => !isNaN(n)); const guess = first.length ? Math.max(...first) + 1 : '';
    modal(`<h2>${outlines.length} units ${isDrop ? 'placed' : 'selected'}</h2><p>Block and level are set to this plan's. Give the units new numbers in one go, or leave them and rename each unit afterwards (select its outline, then Rename unit).</p>
      <label class="f">Start numbering at<input id="gnS" value="${esc(guess)}" placeholder="e.g. 22"></label>
      <label class="f">Numbering order<select id="gnO"><option value="lr">Left to right, then next row down</option><option value="rl">Right to left, then next row down</option><option value="tb">Top to bottom, then next column right</option><option value="keep">Keep each unit's current number</option></select></label>
      <div class="act"><button id="gnX">Leave as is</button><button class="go" id="gnOk">Apply</button></div>`);
    $('gnX').onclick = () => { closeModal(); zs.forEach(q => delete q._srcUnit); };
    $('gnOk').onclick = () => { snap(); const st = parseInt($('gnS').value, 10), ord = $('gnO').value; const c = q => centroid(q.poly);
      let list = outlines.slice(); const rowTol = 0.06;
      if (ord !== 'keep' && !isNaN(st)) {
        if (ord === 'tb') list.sort((a, b) => { const ca = c(a), cb = c(b); return Math.abs(ca[0] - cb[0]) > rowTol ? ca[0] - cb[0] : ca[1] - cb[1]; });
        else list.sort((a, b) => { const ca = c(a), cb = c(b); return Math.abs(ca[1] - cb[1]) > rowTol ? ca[1] - cb[1] : (ord === 'rl' ? cb[0] - ca[0] : ca[0] - cb[0]); });
        list.forEach((u, i) => { const n = String(st + i); const members = zs.filter(q => q !== u && q.kind !== 'unit' && pointInPoly(...centroid(q.poly), u.poly)); u.unit = n; members.forEach(m => m.unit = n); });
      }
      zs.forEach(q => { q.block = ZE.plan.block || q.block; q.level = ZE.plan.level || q.level; delete q._srcUnit; });
      closeModal(); PV.setZones(ZE.zones); PV.setMulti(ids); ZE.dirty = true; panel(); save(); };
    return;
  }
  const cur = zs.find(q => q.unit) || {}, guess = fitted ? (fitted.unit || '') : (isDrop ? nextUnit(cur._srcUnit || cur.unit) : (cur.unit || ''));
  const names = [...new Set(zs.filter(q => q.kind !== 'unit').map(q => q.name).filter(Boolean))];
  modal(`<h2>${fitted ? 'Fitted into Unit ' + esc(fitted.unit || '') : isDrop ? 'Copy placed' : 'Group details'}</h2><p>${fitted ? `The outline that was already there is now the frame: the ${zs.length} copied shapes have been stretched into it and joined to what is around them. ` : ''}${zs.length} shapes${names.length ? ': ' + esc(names.slice(0, 8).join(', ')) + (names.length > 8 ? '…' : '') : ''}. Room and item names are kept; set what applies to the whole group.</p>
    <label class="f">Unit number<input id="gdU" value="${esc(guess)}" list="zdUl"></label>
    <div class="row2"><label class="f">Block<input id="gdB" value="${esc((fitted && fitted.block) || cur.block || '')}" list="blocks"></label><label class="f">Level<input id="gdL" value="${esc((fitted && fitted.level) || cur.level || '')}" list="levels"></label></div>
    <div class="act"><button id="gdX">${isDrop ? 'Leave as is' : 'Cancel'}</button><button class="go" id="gdOk">Apply to ${zs.length} shapes</button></div>`);
  $('gdX').onclick = () => { closeModal(); zs.forEach(q => delete q._srcUnit); };
  $('gdOk').onclick = () => { snap(); const u = $('gdU').value.trim(), b = $('gdB').value.trim(), l = $('gdL').value.trim(); zs.forEach(q => { if (u && (q.kind === 'unit' || q.unit || q.kind === 'room' || q.kind === 'item')) q.unit = u; if (b) q.block = b; if (l) q.level = l; delete q._srcUnit; }); closeModal(); PV.setZones(ZE.zones); PV.setMulti(ids); ZE.dirty = true; panel(); save(); };
}
function copyZone(z, dx, dy, unit) { const c = JSON.parse(JSON.stringify(z)); c.id = uid(); c.poly = c.poly.map(p => [p[0] + dx, p[1] + dy]); if (unit != null && (z.kind === 'unit' || z.unit)) c.unit = unit; return c; }
function nextUnit(u) { const m = /^(.*?)(\d+)$/.exec(String(u || '')); if (!m) return (u || '') + '-copy'; const n = String(+m[2] + 1); return m[1] + (m[2].startsWith('0') ? n.padStart(m[2].length, '0') : n); }
function zoneDetails(z, isNew) {
  if (isNew && z.kind !== 'unit' && z.poly && z.poly.length > 2) {   // a room drawn inside a unit outline belongs to that unit
    const c = centroid(z.poly), host = ZE.zones.filter(q => q.kind === 'unit' && q.poly && q.poly.length > 2 && pointInPoly(c[0], c[1], q.poly)).sort((a, b) => polyArea(a.poly) - polyArea(b.poly))[0];
    if (host) { if (!z.unit) z.unit = host.unit || ''; if (!z.block) z.block = host.block || ''; if (!z.level) z.level = host.level || ''; }
    if (z.kind === 'item') { const room = ZE.zones.filter(q => (q.kind === 'room' || q.kind === 'area') && q.poly && q.poly.length > 2 && pointInPoly(c[0], c[1], q.poly)).sort((a, b) => polyArea(a.poly) - polyArea(b.poly))[0]; if (room) { z.room = room.name; if (!z.unit) z.unit = room.unit || ''; } }
  }
  const kinds = { unit: 'Unit outline', room: 'Room', area: 'Common area', item: 'Item (fixture or fitting)' };
  modal(`<h2>${isNew ? 'New boundary' : 'Boundary details'}</h2>
  <div class="grid">
    <label class="f">Type<select id="zdK">${Object.entries(kinds).map(([k, l]) => `<option value="${k}" ${k === z.kind ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
    <label class="f">Unit number${isNew && z.kind !== 'unit' && z.unit ? ' <span class="muted small">(inside Unit ' + esc(z.unit) + ')</span>' : ''}<input id="zdU" value="${esc(z.unit || '')}" list="zdUl"></label>
    <label class="f full" id="zdNl">Room / area name<input id="zdN" value="${esc(z.name || '')}" list="zdRl" placeholder="Choose an existing name or type a new one"></label>
    <label class="f">Block / building<input id="zdB" value="${esc(z.block || '')}"></label>
    <label class="f">Level<input id="zdL" value="${esc(z.level || '')}"></label>
  </div>
  <datalist id="zdRl">${[...new Set([...S.plans.flatMap(pl => (pl.zones || []).filter(q => q.kind !== 'unit' && q.name).map(q => q.name)), ...(ZE ? ZE.zones.filter(q => q.kind !== 'unit' && q.name).map(q => q.name) : []), ...S.project.rooms])].sort().map(r => `<option>${esc(r)}</option>`).join('')}</datalist><datalist id="zdUl">${unitList(S.project).map(u => `<option>${esc(u)}</option>`).join('')}</datalist>
  <p class="note">A room inside a unit outline takes its unit number automatically, so you can leave Unit blank for rooms.</p>
  <div class="act"><button id="zdX">${isNew ? 'Discard' : 'Cancel'}</button><button class="go" id="zdOk">OK</button></div>`);
  const sync = () => { $('zdNl').style.display = $('zdK').value === 'unit' ? 'none' : ''; }; $('zdK').onchange = sync; sync();
  if (isNew && z.kind === 'unit') setTimeout(() => $('zdU').focus(), 50); else if (isNew) setTimeout(() => $('zdN').focus(), 50);
  $('zdX').onclick = () => { closeModal(); panel(); };
  $('zdOk').onclick = () => { const oldUnit = z.unit; z.kind = $('zdK').value; z.unit = $('zdU').value.trim(); if (!isNew && z.kind === 'unit' && z.unit !== oldUnit) membersOf(z).forEach(m => { if (!m.unit || m.unit === oldUnit) m.unit = z.unit; }); z.name = z.kind === 'unit' ? '' : $('zdN').value.trim(); z.block = $('zdB').value.trim(); z.level = $('zdL').value.trim();
    if (z.kind === 'unit' && !z.unit) return toast('Enter the unit number'); if (z.kind !== 'unit' && !z.name) return toast('Enter the room or area name');
    snap(); if (isNew) ZE.zones.push(z); ZE.dirty = true; closeModal();
    // a new outline takes in the rooms already inside it; a new room is trimmed to the unit around it and takes its number
    let fitNote = '';
    if (isNew && z.kind === 'unit') { const rep = fitToUnit(z); if (rep.n) fitNote = fitMsg(z, rep); }
    else if (isNew && z.kind !== 'area') { const u = unitAround(z); if (u) { const rep = fitToUnit(u, [z]); if (rep.trimmed.length) fitNote = `${z.name} reached outside Unit ${u.unit} and was trimmed to the outline.`; } }
    ZE.PV.setZones(ZE.zones); ZE.PV.selectZone(z); if (fitNote && z.kind !== 'unit') setTimeout(() => toast(fitNote, 7000), 3600);
    if (isNew && z.kind === 'unit') { save().then(() => { modal(`<h2>Unit ${esc(z.unit || '')} outline saved</h2><p>${fitNote ? esc(fitNote) + ' ' : ''}Break it up into rooms now? Each room you draw inside it takes the unit number automatically and is trimmed to the outline.</p><div class="btnlist"><button id="zuRooms">⬠ Draw the rooms in this unit</button><button id="zuNext">⬚ Draw the next unit outline</button><button id="zuDup">⧉ Duplicate a finished unit onto this one</button><button id="zuStop">Stop drawing</button></div>`); $('zuRooms').onclick = () => { closeModal(); ZE.rect = true; S.local.zoneRect = true; saveLocal(); toast('Rectangles on: tap two opposite corners of each room. Untick Rectangles for an L-shape.', 4000); draw('room'); }; $('zuNext').onclick = () => { closeModal(); draw('unit'); }; $('zuDup').onclick = () => { closeModal(); ZE.PV.setMode('zones'); ZE.PV.selectZone(z); panel(); toast('Select a finished unit, tap Duplicate unit, then drag the copy over this outline.', 5000); }; $('zuStop').onclick = () => { closeModal(); ZE.PV.setMode('zones'); panel(); }; }); }
    else if (isNew) { save().then(() => { const kindN = { room: 'room', area: 'common area', item: 'item' }[z.kind]; ZE.PV.setMode('zones'); ZE.PV.selectZone(z); panel();
      if (z.kind === 'item') return toast(`Saved. Press Draw item for the next one, or Done to leave the editor.`, 3500);
      // a room or common area is where items live (kitchen unit, vanity, shower…), so offer to draw one straight away
      modal(`<h2>${esc(z.name || kindN)} saved</h2><p>Draw an item inside it now? An item is a fitting people raise defects against: kitchen unit, vanity, shower, wardrobe, hot water cupboard. Each one you draw inside this ${kindN} takes its name and unit automatically.</p><div class="btnlist"><button id="zrItem">▣ Draw an item in this ${kindN}</button><button id="zrNext">⬚ Draw the next ${kindN}</button><button id="zrStop">Stop drawing</button></div>`);
      $('zrItem').onclick = () => { closeModal(); draw('item'); };
      $('zrNext').onclick = () => { closeModal(); draw(z.kind); };
      $('zrStop').onclick = () => { closeModal(); ZE.PV.setMode('zones'); panel(); };
    }); } else panel(); };
}
async function save() {
  if (ZE.faceEdit) return saveFace();
  const p = ZE.plan; p.zones = ZE.zones.filter(z => z.kind !== 'face' && z.kind !== 'band' && z.kind !== 'bandro').map(z => ({ id: z.id, kind: z.kind, name: z.name || '', unit: z.unit || '', block: z.block || '', level: z.level || '', ...(z.room ? { room: z.room } : {}), poly: z.poly.map(q => [+q[0].toFixed(5), +q[1].toFixed(5)]) }));
  try { await S.store.savePlan(S.project.id, p); ZE.dirty = false; toast('Boundaries saved'); panel(); } catch (e) { toast('Could not save: ' + e.message, 5000); }
}
async function close(fromBack) {
  if (!ZE) return;
  if (ZE.dirty && !fromBack && !(await confirmBox('Close without saving your boundary changes?', 'Close without saving'))) return;
  if (ZE.dirty && fromBack) { await save(); }
  document.removeEventListener('keydown', zoneKeys);
  const PV = ZE.PV; ['onDrawn', 'onZoneSelect', 'onDraftChange', 'onZoneDragStart', 'onZoneEdit', 'onVertexAdded', 'onVertexSelect', 'onMultiChange', 'onGroupMoved', 'onEditStart'].forEach(k => delete PV.o[k]); PV.marquee = false; PV.setMulti([]);
  PV.selectZone(null); PV.setMode('view'); PV.hideKinds = null; PV.guides = null; $('zonePanel').classList.remove('show'); $('planPane').classList.remove('zeditor'); ZE = null; if (!fromBack) Nav.closed('zones'); await X.reloadProject();
}

/* ================================================================ import */
export function importDialog() {
  modal(`<h2>Import a register</h2>
  <div class="btnlist"><button id="imX">📊 Excel or CSV<small>e.g. a consultant's observation schedule. You match the columns.</small></button><button id="imJ">🗂 Defects backup (.json)<small>From the v1 Godley tool (Settings > Backup), with photos</small></button></div>
  <input type="file" id="imF" hidden><div class="act"><button id="imC">Close</button></div>`);
  $('imC').onclick = closeModal;
  $('imX').onclick = () => { $('imF').accept = '.xlsx,.xls,.csv'; $('imF').onchange = e => e.target.files[0] && importSheet(e.target.files[0]); $('imF').click(); };
  $('imJ').onclick = () => { $('imF').accept = '.json,application/json'; $('imF').onchange = e => e.target.files[0] && importJson(e.target.files[0]); $('imF').click(); };
}
const MAP_FIELDS = [['extRef', 'Reference / number', /^(obs|no|ref|item|#|id)/i], ['title', 'Title / element', /element|title|item desc|subject/i], ['desc', 'Description', /desc|remark|observ|comment|issue|defect/i], ['action', 'Action required', /action|resolution|required/i], ['status', 'Status', /status/i], ['severity', 'Severity / category', /categ|sever|priority|class/i], ['location', 'Location (free text)', /space|location|area|room|level|unit/i], ['unit', 'Unit', /^unit$/i], ['room', 'Room', /^room$/i], ['elevation', 'Elevation', /elev/i], ['trade', 'Trade', /trade/i], ['responsible', 'Responsible', /respons|assign|contractor$/i], ['dateRaised', 'Date raised', /date/i], ['contractor', 'Contractor response', /miles|contractor resp|response/i], ['notes', 'Other notes', /consultant|maynard|note|qa/i]];
export async function importSheet(file) {
  const b = busy('Reading the file…');
  try {
    const XLSX = await xlsxReader();
    const wb = XLSX.read(await file.arrayBuffer(), { cellDates: true }); b.done();
    // The contractor's own register (Unit | Description | Contractor | Interior/Exterior | Completed) with its items already in the app:
    // this is an update of that register, not a fresh import, so offer that first.
    if (!file._asNew && /\.xlsx$/i.test(file.name) && X.Sync && S.defects.some(q => (q.ext || {})['Register row'])) {
      const first = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: '', raw: false }).slice(0, 30);
      if (first.some(r => /^unit$/i.test(String(r[0]).trim()) && /^description$/i.test(String(r[1]).trim()) && /completed/i.test(String(r[4] || '')))) {
        modal(`<h2>This is the contractor's register</h2><p><b>${esc(file.name)}</b> is the register whose items are already in this project.</p>${file._handle ? '<button class="bigcam" id="rgLink">🔗 Link this file so it stays up to date</button><p class="note">The app reads this file and saves changes back into it from now on, with no dragging or downloading. Recommended if this copy is in your OneDrive folder.</p><div class="rdmore"><a href="#" id="rgUp">or just update from it this once</a></div>' : '<button class="bigcam" id="rgUp">Update from it (recommended)</button>'}<p class="note">Compares it with the app and shows you every change first. Nothing is duplicated. To keep it linked so this happens without choosing the file, use the menu: Update the contractor's spreadsheet.</p><div class="act"><button id="rgX">Cancel</button><button id="rgNew">Import every row as a new defect</button></div>`);
        $('rgX').onclick = closeModal; $('rgUp').onclick = e => { e.preventDefault(); closeModal(); X.Sync.fromFile(file); }; if ($('rgLink')) $('rgLink').onclick = () => { closeModal(); X.Sync.linkHandle(file._handle); }; $('rgNew').onclick = async () => { if (!(await confirmBox('Import every row as a new defect? The register items already in this project will be duplicated.', 'Import as new'))) return; closeModal(); file._asNew = true; importSheet(file); };
        return;
      }
    }
    const pickSheet = name => { const rows = XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, defval: '', raw: false }); let hi = 0, best = 0; rows.slice(0, 15).forEach((r, i) => { const n = r.filter(c => String(c).trim() && isNaN(c)).length; if (n > best) { best = n; hi = i; } }); return { rows, hi }; };
    let sheet = wb.SheetNames.find(n => !/dash|summary|closed/i.test(n)) || wb.SheetNames[0], cur = pickSheet(sheet);
    const ui = () => {
      const hdr = cur.rows[cur.hi] || [], colOpts = v => '<option value="">(none)</option>' + hdr.map((h, i) => `<option value="${i}" ${String(v) === String(i) ? 'selected' : ''}>${esc(h || 'Column ' + (i + 1))}</option>`).join('');
      const guess = {}; MAP_FIELDS.forEach(([k, , re]) => { const i = hdr.findIndex((h, j) => re.test(String(h)) && !Object.values(guess).includes(j)); if (i >= 0) guess[k] = i; });
      const data = cur.rows.slice(cur.hi + 1).filter(r => r.some(c => String(c).trim()));
      modal(`<h2>Import ${esc(file.name)}</h2>
      <div class="grid"><label class="f">Sheet<select id="isS">${wb.SheetNames.map(n => `<option ${n === sheet ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></label><label class="f">Header row<input id="isH" type="number" min="1" value="${cur.hi + 1}"></label></div>
      <p class="note">${data.length} rows found. Match the columns (best guesses are filled in):</p>
      <table class="t">${MAP_FIELDS.map(([k, l]) => `<tr><td>${esc(l)}</td><td><select data-m="${k}">${colOpts(guess[k])}</select></td></tr>`).join('')}</table>
      <h3 class="sec">Options</h3>
      <div class="grid"><label class="f">ID prefix for these items<input id="isP" value="${esc((file.name.match(/maynard|mm/i) ? 'MM' : 'EXT'))}" maxlength="4"></label><label class="f">Source<input id="isSrc" value="${esc(/maynard/i.test(file.name) ? 'Maynard Marks' : 'Consultant inspection')}" list="isSrcL"></label></div>
      <datalist id="isSrcL">${S.project.sources.map(s => `<option>${esc(s)}</option>`).join('')}</datalist>
      <div class="opt"><input type="checkbox" id="isSkip" checked><label for="isSkip">Skip rows whose status is Closed</label></div>
      <div class="opt"><input type="checkbox" id="isTri" checked><label for="isTri">${S.project.severities.includes('To triage') ? 'Set severity to "To triage" (keep their category in the notes)' : 'Leave the ' + esc(sevLabel(S.project).toLowerCase()) + ' at the default where their category does not match this project\'s list'}</label></div>
      <p class="note">Photos embedded in Excel are not imported. Add them to the items afterwards, or ask for a converted file with photos.</p>
      <div class="act"><button id="isX">Cancel</button><button class="go" id="isGo">Import</button></div>`, true);
      $('isX').onclick = closeModal;
      $('isS').onchange = e => { sheet = e.target.value; cur = pickSheet(sheet); ui(); };
      $('isH').onchange = e => { cur.hi = Math.max(0, +e.target.value - 1); ui(); };
      $('isGo').onclick = async () => {
        const m = {}; document.querySelectorAll('[data-m]').forEach(s => { if (s.value !== '') m[s.dataset.m] = +s.value; });
        const g = (r, k) => m[k] != null ? String(r[m[k]] ?? '').trim() : '';
        const pre = ($('isP').value.trim() || 'EXT').toUpperCase(), src = $('isSrc').value.trim(), skip = $('isSkip').checked, tri = $('isTri').checked, t = new Date().toISOString(), out = [];
        data.forEach((r, i) => {
          const st = mapStatus(g(r, 'status')); if (skip && st === 'Closed') return;
          const ref = g(r, 'extRef') || String(i + 1); const loc = parseLoc(g(r, 'location'));
          const ext = {}; MAP_FIELDS.forEach(([k, l]) => { const v = g(r, k); if (v && !['title', 'desc', 'extRef'].includes(k)) ext[l] = v; });
          const desc = g(r, 'desc'), title = g(r, 'title') || desc.split(/[.,;]/)[0].slice(0, 60);
          out.push({ id: pre + '-' + (/^\d+$/.test(ref) ? ref.padStart(3, '0') : ref.replace(/[^\w-]/g, '')), extRef: ref, source: src, dateRaised: toISO(g(r, 'dateRaised')) || todayISO(), title, desc, action: '', element: g(r, 'title'), unit: g(r, 'unit') || loc.unit, room: g(r, 'room') || [loc.room, g(r, 'elevation') && g(r, 'elevation') + ' elevation'].filter(Boolean).join(', '), block: loc.block, level: '', type: S.project.types[0], severity: sevMatch(S.project, g(r, 'severity')) && (!tri || !S.project.severities.includes('To triage')) ? sevMatch(S.project, g(r, 'severity')) : (tri && S.project.severities.includes('To triage') ? 'To triage' : sevDefault(S.project)), trade: S.project.trades.find(x => x.toLowerCase() === g(r, 'trade').toLowerCase()) || guessTrade(title + ' ' + desc), responsible: g(r, 'responsible') || S.project.responsible[0], targetDate: '', status: st, plan: '', x: null, y: null, photos: [], ext, history: [{ t, who: S.user.name, txt: `Imported from ${file.name} (${sheet}, row ${cur.hi + 2 + i}).` }].concat(g(r, 'action') ? [{ t, who: src || 'Import', txt: 'Resolution note: ' + g(r, 'action') }] : []), created: t, updated: t, createdBy: S.user.email, updatedBy: S.user.email });
        });
        await saveImported(out);
      };
    };
    ui();
  } catch (e) { b.done(); toast('Could not read that file: ' + e.message, 6000); }
}
export async function importJson(file) {
  let j; try { j = JSON.parse(await file.text()); } catch (e) { return toast('That is not a backup file'); }
  if (j.type === 'template' && j.project) { if (!S.sup) return toast('Only a system administrator can create a project from a template'); const m = await import('./setup.js'); return m.newProjectWizard(j); }
  if (j.type === 'aicontext' && (j.text || j.typicals)) { if (!S.project) return toast('Open the project first'); if (!can.admin()) return toast('Only a project admin can change the AI knowledge'); const patch = {}; if (j.text) patch.aiContext = j.text; if (Array.isArray(j.typicals)) patch.typicals = j.typicals; await S.store.updateProject(S.project.id, patch); Object.assign(S.project, patch); toast('AI project knowledge updated' + (j.typicals ? ' with ' + j.typicals.length + ' typical defects' : ''), 5000); return; }
  if (j.type === 'history' && Array.isArray(j.items)) {
    if (!S.project) return toast('Open the project first'); if (!can.edit()) return toast('Your role cannot import');
    const done = (S.project.historyPacks || []).includes(j.id);
    const have = j.items.filter(x => S.defects.some(d => d.id === x.id)), lines = have.reduce((a, x) => a + x.history.length, 0);
    modal(`<h2>${esc(j.title || 'Import history')}</h2>${done ? '<p class="note"><b>Already applied to this project.</b> Applying again adds nothing new (identical lines are not duplicated).</p>' : ''}<p>${have.length} of ${j.items.length} items match defects in this project; ${lines} dated history lines will be added to their comment trails, oldest first. Existing history is kept.</p><p class="note" id="hiSt"></p><div class="act"><button id="hiX">Cancel</button><button class="go" id="hiGo">Add history</button></div>`);
    $('hiX').onclick = closeModal;
    $('hiGo').onclick = async () => { $('hiGo').disabled = true; let n = 0; try { for (const x of have) { $('hiSt').textContent = `Updating ${++n} of ${have.length}…`; const d = S.defects.find(q => q.id === x.id); const old = JSON.stringify((d.history || []).map(h => [h.t, h.who, h.txt])); const add = x.history.filter(h => !old.includes(JSON.stringify([h.t, h.who, h.txt]))); if (add.length) await S.store.updateDefect(S.project.id, x.id, { historyImported: j.id }, add); } await S.store.updateProject(S.project.id, { historyPacks: [...(S.project.historyPacks || []), j.id] }); S.project.historyPacks = [...(S.project.historyPacks || []), j.id]; closeModal(); toast('History added to ' + have.length + ' defects', 5000); } catch (e) { $('hiSt').textContent = ''; toast('Stopped: ' + e.message, 7000); $('hiGo').disabled = false; } };
    return;
  }
  if (j.type === 'categories' && Array.isArray(j.list)) {
    if (!S.project) return toast('Open the project first'); if (!can.admin()) return toast('Only a project admin can change the category scheme');
    const np = { ...S.project, severities: j.list, sevMajor: j.serious || [] }, map = j.map || {};
    const target = d => { const c = (d.ext && (d.ext.Category || d.ext.category)) || (d.mm && d.mm.category) || ''; return sevMatch(np, c) || (j.list.includes(d.severity) ? d.severity : (map[d.severity] || '')); };
    const rows = S.defects.map(d => ({ d, to: target(d) })), ch = rows.filter(r => r.to && r.to !== r.d.severity), left = rows.filter(r => !r.to);
    const cnt = {}; ch.forEach(r => { const k = (r.d.severity || '(blank)') + ' → ' + r.to; cnt[k] = (cnt[k] || 0) + 1; }); const lc = {}; left.forEach(r => { lc[r.d.severity || '(blank)'] = (lc[r.d.severity || '(blank)'] || 0) + 1; });
    modal(`<h2>${esc(j.title || 'Category scheme')}</h2><p>${esc(j.note || '')}</p><table class="t"><tr><th>${esc(j.label || 'Severity')}</th><th></th></tr>${j.list.map(s => `<tr><td>${esc(s)}</td><td>${(j.serious || []).includes(s) ? 'counted as serious' : ''}${j.default === s ? 'default for new items' : ''}</td></tr>`).join('')}</table><h3 class="sec">Existing defects</h3>${ch.length ? `<table class="t"><tr><th>Change</th><th>Items</th></tr>${Object.entries(cnt).map(([k, n]) => `<tr><td>${esc(k)}</td><td>${n}</td></tr>`).join('')}</table>` : '<p class="note">No existing defects need changing.</p>'}${left.length ? `<p class="note"><b>${left.length} item${left.length === 1 ? '' : 's'} will keep the old value</b> because there is no clear match (${esc(Object.entries(lc).map(([k, n]) => k + ': ' + n).join(', '))}). Set these by hand; they stay visible under their old value.</p>` : ''}<p class="note" id="ctSt"></p><div class="act"><button id="ctX">Cancel</button><button class="go" id="ctGo">Adopt this scheme</button></div>`, true);
    $('ctX').onclick = closeModal;
    $('ctGo').onclick = async () => {
      $('ctGo').disabled = true; const t = new Date().toISOString(); let n = 0;
      try {
        const patch = { severities: j.list, sevLabel: j.label || '', sevMajor: j.serious || [], sevDefault: j.default || '' }; if (j.aiText) patch.aiContext = j.aiText;
        await S.store.updateProject(S.project.id, patch); Object.assign(S.project, patch);
        for (const r of ch) { $('ctSt').textContent = `Updating ${++n} of ${ch.length}…`; await S.store.updateDefect(S.project.id, r.d.id, { severity: r.to }, [{ t, who: S.user.name, txt: `${j.label || 'Severity'} set to "${r.to}" (was "${r.d.severity || '-'}") when the ${j.title || 'category scheme'} was adopted.` }]); r.d.severity = r.to; }
        closeModal(); await X.reloadProject(); X.render(); toast(`${j.label || 'Severity'} scheme adopted; ${n} defect${n === 1 ? '' : 's'} updated${j.aiText ? '; AI knowledge updated' : ''}`, 7000);
      } catch (e) { $('ctSt').textContent = ''; toast('Stopped: ' + e.message, 7000); $('ctGo').disabled = false; }
    };
    return;
  }
  if (j.type === 'incoming' && Array.isArray(j.items)) {
    if (!S.project) return toast('Open the project first'); if (!can.edit()) return toast('Your role cannot import');
    const pre = String(j.prefix || 'EXT').toUpperCase(), have = new Set(S.defects.map(d => d.extRef).filter(Boolean)), items = j.items.filter(it => !have.has(it.ref)), dup = j.items.length - items.length;
    const by = {}; items.forEach(it => { const k = it.pin === 'ask' || it.pin === 'none' ? 'For you to pin' : it.pin === 'unit' ? 'Centre of the unit' : it.pin === 'elev' ? 'Elevation, middle of the unit face' : it.pin === 'item' ? 'On the fixture' : 'Centre of the room or area'; by[k] = (by[k] || 0) + 1; });
    modal(`<h2>${esc(j.title || 'Incoming defects')}</h2><p>${esc(j.note || '')}</p><p><b>${items.length}</b> new items will be added as ${esc(pre)}-001 onwards.${dup ? ` ${dup} are already in this project and are skipped.` : ''}</p><table class="t"><tr><th>Where the pin goes</th><th>Items</th></tr>${Object.entries(by).map(([k, n]) => `<tr><td>${esc(k)}</td><td>${n}</td></tr>`).join('')}</table>${j.map ? `<label class="chk"><input type="checkbox" id="inOld" ${j.numbering === 'old' ? 'checked' : ''}> ${esc(j.mapLabel || 'Unit numbers in this list are the old numbers: convert them to the current numbers')}</label>` : ''}<p class="note">Items whose room or fixture has no boundary drawn fall back to the centre of the unit, or join the "to pin" list if the unit is not found. After the import you can go through the "to pin" list one at a time.</p><p class="note" id="inSt"></p>${dup ? `<p class="note"><b>${dup} of these are already in this project.</b> If their unit numbers were loaded the wrong way, set the tick box above the way it should be and press "Correct the unit numbers". Each affected item moves to the right unit and is re-pinned; nothing is duplicated.</p>` : ''}<div class="act"><button id="inX">Cancel</button>${dup ? '<button id="inFix">Correct the unit numbers</button>' : ''}${items.length ? '<button class="go" id="inGo">Import and pin</button>' : ''}</div>`, true);
    // put one incoming item on the plans by its rule; returns true when it was pinned
    const place = (d, it, unit) => {
      let patch = null;
      if (it.pin === 'item' || it.pin === 'room') patch = X.pinPatch(d, null, null, null, it.room, it.item);
      else if (it.pin === 'unit') patch = X.pinPatch(d, null, null, null, '', '');
      else if (it.pin === 'elev') { const sp = unit ? X.elevSpot(unit) : null; if (sp) { patch = X.pinPatch(d, sp.plan.id, sp.x, sp.y); if (patch) patch.zoneHit = 'General location: ' + (sp.face ? sp.face + ' of ' : 'exterior of ') + 'Unit ' + unit + (patch.zoneHit ? ' (' + patch.zoneHit + ')' : ''); } else patch = X.pinPatch(d, null, null, null, 'Deck / patio', ''); }
      else if (it.pin === 'area') patch = X.pinPatch(d, null, null, null, it.room, '', { block: it.block, level: it.level, strict: true });
      if (patch) { Object.assign(d, patch); if (it.surface) d.surface = it.surface; if (it.general) { d.ext['Location note'] = it.general; if (it.pin !== 'elev') d.zoneHit = it.general; } if (it.pin === 'unit') { d.room = ''; d.item = ''; d.zoneHit = 'Whole unit (pinned at the centre of Unit ' + unit + ')'; } d.needsPin = false; } else d.needsPin = true;
      return !d.needsPin;
    };
    if (j.contractorCloses && j.source && can.admin() && !(S.project.selfCloseSources || []).includes(j.source)) { const list = [...(S.project.selfCloseSources || []), j.source]; try { await S.store.updateProject(S.project.id, { selfCloseSources: list }); S.project.selfCloseSources = list; $('inSt').textContent = 'Set: the contractor can close items from "' + j.source + '" themselves.'; } catch (e) { $('inSt').textContent = 'Could not save the contractor-close setting: ' + e.message; } }
    $('inX').onclick = closeModal;
    if ($('inFix')) $('inFix').onclick = async () => {
      const conv = $('inOld') && $('inOld').checked, t = new Date().toISOString(); $('inFix').disabled = true; let n = 0, same = 0;
      try {
        const ex = j.items.filter(it => have.has(it.ref) && it.unit);
        for (const it of ex) { const d0 = S.defects.find(q => q.extRef === it.ref); if (!d0) continue; const unit = String(conv && j.map && j.map[it.unit] ? j.map[it.unit] : it.unit); if (String(d0.unit) === unit) { same++; continue; }
          const d = JSON.parse(JSON.stringify(d0)); Object.assign(d, { unit, plan: '', x: null, y: null, plan2: null, x2: null, y2: null, room: '', item: '', block: it.block || '', level: it.level || '', zoneHit: '', autoLoc: null, surface: '' }); d.ext = { ...(d.ext || {}), 'Listed under': it.area + (conv && j.map && j.map[it.unit] ? ' (old number; now Unit ' + unit + ')' : '') }; delete d.ext['Location note'];
          place(d, it, unit); $('inSt').textContent = `Correcting ${++n}…`;
          const patch = {}; ['unit', 'plan', 'x', 'y', 'plan2', 'x2', 'y2', 'room', 'item', 'block', 'level', 'zoneHit', 'autoLoc', 'surface', 'ext', 'needsPin'].forEach(k => { patch[k] = d[k] === undefined ? null : d[k]; });
          await S.store.updateDefect(S.project.id, d0.id, patch, [{ t, who: S.user.name, txt: `Unit corrected from ${d0.unit || '-'} to ${unit} (the list was ${conv ? 'in the old numbers' : 'already in the current unit numbers'}); pin moved to match.` }]); Object.assign(d0, patch); }
        closeModal(); await X.reloadProject(); X.render();
        modal(`<h2>Unit numbers corrected</h2><p><b>${n}</b> item${n === 1 ? '' : 's'} moved to the right unit and re-pinned. ${same} were already on the right unit and were not touched.</p><div class="act"><button class="go" id="inOk2">Done</button></div>`); $('inOk2').onclick = closeModal;
      } catch (e) { $('inSt').textContent = ''; toast('Stopped: ' + e.message, 7000); $('inFix').disabled = false; }
    };
    if ($('inGo')) $('inGo').onclick = async () => {
      const conv = $('inOld') && $('inOld').checked, t = new Date().toISOString(), p = S.project, out = []; let n = S.defects.reduce((m, d) => d.id.startsWith(pre + '-') ? Math.max(m, parseInt(d.id.slice(pre.length + 1), 10) || 0) : m, 0), pinned = 0;
      const resp = p.responsible.find(r => /miles/i.test(r)) || (p.contractor && p.responsible.includes(p.contractor) ? p.contractor : p.responsible[0]);
      items.forEach(it => {
        const unit = it.unit ? String(conv && j.map[it.unit] ? j.map[it.unit] : it.unit) : '';
        const d = { id: pre + '-' + String(++n).padStart(3, '0'), extRef: it.ref, source: j.source || 'Import', dateRaised: j.date || todayISO(), title: it.desc.length > 70 ? it.desc.slice(0, 67).replace(/\s+\S*$/, '') + '…' : it.desc, desc: it.desc, action: '', element: '', unit, room: it.pin === 'ask' || it.pin === 'area' ? (it.room || '') : '', block: it.block || '', level: it.level || '', type: p.types[0], severity: sevMatch(p, j.category) || sevDefault(p), trade: guessTrade(it.desc), responsible: resp, subcontractor: it.sub || '', targetDate: '', status: 'Open', plan: '', x: null, y: null, photos: [],
          ext: { 'Listed under': it.area + (conv && it.unit && j.map[it.unit] ? ' (old number; now Unit ' + unit + ')' : ''), 'Interior / exterior': it.ie || '', 'Subcontractor': it.sub || '', 'Register row': String(it.row || '') }, history: [{ t, who: S.user.name, txt: `Imported from ${j.title || file.name}.` }], created: t, updated: t, createdBy: S.user.email, updatedBy: S.user.email };
        if (place(d, it, unit)) pinned++;
        out.push(JSON.parse(JSON.stringify(d)));
      });
      await saveImported(out); await X.reloadProject(); X.render(); const left = out.length - pinned;
      modal(`<h2>${out.length} items imported</h2><p><b>${pinned}</b> pinned from their description. <b>${left}</b> need you to place them.</p><p class="note">The "to pin" list shows each one in turn on the plan for its unit. Tap where it is, Skip to leave it, Stop to finish. You can come back to it any time from the menu: Items to pin.</p><div class="act"><button id="inLater">Later</button>${left ? '<button class="go" id="inPin">Pin them now</button>' : ''}</div>`); $('inLater').onclick = closeModal; if ($('inPin')) $('inPin').onclick = () => X.pinQueue();
    };
    return;
  }
  if (j.type === 'updates' && Array.isArray(j.items)) {
    if (!S.project) return toast('Open the project first'); if (!can.edit()) return toast('Your role cannot import');
    const rows = j.items.map(it => { const d = S.defects.find(q => q.id === it.id); if (!d) return { it }; const old = JSON.stringify((d.history || []).map(h => [h.t, h.who, h.txt])), add = (it.history || []).filter(h => !old.includes(JSON.stringify([h.t, h.who, h.txt]))); const st = it.status && it.status !== d.status && (!it.statusFrom || it.statusFrom.includes(d.status)) ? it.status : ''; const extCh = it.ext && Object.entries(it.ext).some(([k, v]) => ((d.ext || {})[k] || '') !== v); return { it, d, add, st, extCh, held: !!(it.status && it.status !== d.status && !st) }; });
    const hit = rows.filter(r => r.d && (r.add.length || r.st || r.extCh)), sts = hit.filter(r => r.st), held = rows.filter(r => r.held), miss = rows.filter(r => !r.d);
    modal(`<h2>${esc(j.title || 'Register update')}</h2><p>${esc(j.note || '')}</p><p><b>${hit.length}</b> of ${rows.length} items have something new.${miss.length ? ` ${miss.length} are not in this project.` : ''}</p>${sts.length ? `<table class="t"><tr><th>Item</th><th>Status</th></tr>${sts.map(r => `<tr><td>${esc(r.d.id)} ${esc((r.d.title || '').slice(0, 40))}</td><td>${esc(r.d.status)} → <b>${esc(r.st)}</b></td></tr>`).join('')}</table>` : ''}${held.length ? `<p class="note">${held.length} status change${held.length === 1 ? ' is' : 's are'} not applied because the item has been moved on in the app since (${esc(held.map(r => r.d.id + ' is ' + r.d.status).join(', '))}).</p>` : ''}<p class="note">New responses are added to each item's comment trail and original record. Nothing is removed.</p><p class="note" id="upSt"></p><div class="act"><button id="upX">Cancel</button><button class="go" id="upGo">Apply update</button></div>`, true);
    $('upX').onclick = closeModal;
    $('upGo').onclick = async () => { $('upGo').disabled = true; let n = 0; const t = new Date().toISOString();
      try { for (const r of hit) { $('upSt').textContent = `Updating ${++n} of ${hit.length}…`; const patch = {}; if (r.st) patch.status = r.st; if (r.extCh) patch.ext = { ...(r.d.ext || {}), ...r.it.ext }; const hist = r.add.concat(r.st ? [{ t, who: S.user.name, txt: `Status ${r.d.status} → ${r.st} (${j.title || 'register update'}).` }] : []); await S.store.updateDefect(S.project.id, r.d.id, patch, hist); Object.assign(r.d, patch); }
        closeModal(); await X.reloadProject(); X.render(); toast(`${hit.length} item${hit.length === 1 ? '' : 's'} updated, ${sts.length} status change${sts.length === 1 ? '' : 's'}`, 6000); } catch (e) { $('upSt').textContent = ''; toast('Stopped: ' + e.message, 7000); $('upGo').disabled = false; } };
    return;
  }
  if (j.type === 'subcontractors' && Array.isArray(j.list)) {
    if (!S.project) return toast('Open the project first'); if (!can.write()) return toast('Your role cannot change the subcontractor list');
    const cur = S.project.subcontractors || [], low = new Set(cur.map(x => x.toLowerCase())), add = j.list.filter(n => !low.has(String(n).toLowerCase()));
    modal(`<h2>${esc(j.title || 'Subcontractor list')}</h2><p>${esc(j.note || '')}</p><p><b>${add.length}</b> new name${add.length === 1 ? '' : 's'} to add; ${j.list.length - add.length} already on the list.</p><p class="note">${add.map(esc).join(' · ')}</p><div class="act"><button id="sbX">Cancel</button>${add.length ? '<button class="go" id="sbGo">Add to the list</button>' : ''}</div>`);
    $('sbX').onclick = closeModal; if ($('sbGo')) $('sbGo').onclick = async () => { try { const list = [...cur, ...add].sort((a, b) => a.localeCompare(b)); await S.store.updateProject(S.project.id, { subcontractors: list }); S.project.subcontractors = list; closeModal(); X.render(); toast(add.length + ' subcontractors added to the list', 5000); } catch (e) { toast('Could not save: ' + e.message, 6000); } };
    return;
  }
  if (j.type === 'pins' && Array.isArray(j.items)) {
    if (!S.project) return toast('Open the project first'); if (!can.edit()) return toast('Your role cannot import');
    const planFor = c => S.plans.find(p => String(p.code || '').replace(/\D/g, '').startsWith(String(c))) || S.plans.find(p => String(p.name || '').replace(/[\s-]/g, '').includes(String(c)));
    const rows = j.items.map(it => { const d = S.defects.find(q => q.id === it.id), pl = it.code ? planFor(it.code) : null; return { it, d, pl, has: !!(d && d.plan && d.x != null), ok: !!d && (it.x != null ? !!pl : true) }; });
    const ok = rows.filter(r => r.ok), has = ok.filter(r => r.has), noD = rows.filter(r => !r.d), noP = rows.filter(r => r.d && !r.ok);
    modal(`<h2>${esc(j.title || 'Pin locations')}</h2><p>${esc(j.note || '')}</p><p><b>${ok.length} of ${rows.length}</b> items in this file match a defect and a plan in this project.${noD.length ? ` ${noD.length} are not in this project.` : ''}${noP.length ? ` ${noP.length} point at a drawing that is not loaded as a plan (${esc([...new Set(noP.map(r => 'A-' + r.it.code))].join(', '))}).` : ''}</p>${has.length ? `<label class="chk"><input type="checkbox" id="pnRep"> ${has.length} already have a pin. Tick to move them to the location in this file (otherwise they are left alone)</label>` : ''}<p class="note">Each pin is placed exactly as if you had tapped the plan: elevation pins also land on the floor plan, and unit and room are filled in where they are empty. Nothing else on the defect changes.</p><p class="note" id="pnSt"></p><div class="act"><button id="pnX">Cancel</button><button class="go" id="pnGo">Place pins</button></div>`);
    $('pnX').onclick = closeModal;
    $('pnGo').onclick = async () => {
      $('pnGo').disabled = true; const rep = $('pnRep') && $('pnRep').checked; let n = 0, skip = 0, miss = []; const t = new Date().toISOString();
      try {
        for (const r of ok) {
          if (r.has && !rep) { skip++; continue; }
          const patch = X.pinPatch(r.d, r.pl ? r.pl.id : null, r.it.x ?? null, r.it.y ?? null, r.it.room); if (!patch) { miss.push(r.it.id); continue; }
          $('pnSt').textContent = `Placing ${n + 1}…`;
          await S.store.updateDefect(S.project.id, r.d.id, patch, [{ t, who: S.user.name, txt: 'Pin placed from file: ' + (r.it.note || j.title || 'pin locations') }]); Object.assign(r.d, patch); n++;
        }
        closeModal(); X.render();
        modal(`<h2>Pins placed</h2><p><b>${n}</b> pin${n === 1 ? '' : 's'} placed.${skip ? ` ${skip} left alone because they already had a pin.` : ''}${miss.length ? ` ${miss.length} could not be placed because no matching room boundary was found (${esc(miss.join(', '))}).` : ''}</p><p class="note">Open the Plan tab to see them. Drag any pin to adjust it.</p><div class="act"><button class="go" id="pnOk">Done</button></div>`); $('pnOk').onclick = closeModal;
      } catch (e) { $('pnSt').textContent = ''; toast('Stopped: ' + e.message, 7000); $('pnGo').disabled = false; }
    };
    return;
  }
  if (j.type === 'zones-export' && Array.isArray(j.plans)) { j = { ...j, type: 'zones', numbering: 'new', title: 'Boundaries backup' + (j.exported ? ' from ' + dayOf(j.exported) : ''), note: 'This is a boundaries export. Restoring it puts the boundaries on each plan back to how they were when it was exported.', plans: j.plans.filter(p => p.kind !== 'elevation' && (p.zones || []).length).map(p => ({ key: p.id, name: p.name, zones: p.zones })) }; }
  if (j.type === 'zones' && Array.isArray(j.plans)) {
    if (!S.project) return toast('Open the project first'); if (!can.admin()) return toast('Only a project admin can change boundaries');
    const findPlan = p => S.plans.find(x => x.id === p.key) || S.plans.find(x => p.key && ((p.key === 'AG' && /Block A/i.test(x.name) && /Ground/i.test(x.name)) || (p.key === 'AF' && /Block A/i.test(x.name) && /First/i.test(x.name)) || (p.key === 'BG' && /Block B/i.test(x.name) && /Ground/i.test(x.name)) || (p.key === 'BF' && /Block B/i.test(x.name) && /First/i.test(x.name)))) || S.plans.find(x => x.name === p.name || x.code === p.code);
    const map = j.numbering === 'new' ? null : (S.project.renumberMap || null), rows = j.plans.map(p => ({ p, t: findPlan(p) }));
    modal(`<h2>${esc(j.title || 'Room boundaries')}</h2><p>${esc(j.note || '')}</p><table class="t"><tr><th>Plan</th><th>Now</th><th>Replace with</th></tr>${rows.map(r => `<tr><td>${esc(r.t ? r.t.name : (r.p.name || r.p.key) + ' (not found)')}</td><td>${r.t ? (r.t.zones || []).length : '-'}</td><td>${r.p.zones.length}</td></tr>`).join('')}</table>${map ? '<p class="note">Unit renumbering has been applied to this project, so unit numbers in the file will be mapped to the new numbers.</p>' : ''}<p class="note"><b>This replaces every boundary on those plans</b>, including any you drew by hand on them. Other plans are untouched.</p><div class="act"><button id="zpX">Cancel</button><button class="go" id="zpGo">Replace boundaries</button></div>`);
    $('zpX').onclick = closeModal;
    $('zpGo').onclick = async () => { $('zpGo').disabled = true; let n = 0; try { for (const r of rows) { if (!r.t) continue; const zones = r.p.zones.map(z => ({ ...z, id: z.id || uid(), unit: (map && z.unit && map[z.unit]) ? map[z.unit] : (z.unit || ''), block: z.block || r.t.block || '', level: z.level || r.t.level || '' })); await S.store.savePlan(S.project.id, { ...r.t, zones }); n++; } closeModal(); await X.reloadProject(); toast(`Boundaries replaced on ${n} plan${n === 1 ? '' : 's'}`, 5000); } catch (e) { toast('Stopped: ' + e.message, 6000); $('zpGo').disabled = false; } };
    return;
  }
  if (j.type === 'plangrids' && Array.isArray(j.plans)) {
    if (!S.project) return toast('Open the project first'); if (!can.admin()) return toast('Only a project admin can change plans');
    const keyPlan = k => S.plans.find(x => (k === 'AG' && /Block A/i.test(x.name) && /Ground/i.test(x.name)) || (k === 'AF' && /Block A/i.test(x.name) && /First/i.test(x.name)) || (k === 'BG' && /Block B/i.test(x.name) && /Ground/i.test(x.name)) || (k === 'BF' && /Block B/i.test(x.name) && /First/i.test(x.name)));
    let n = 0, ne = 0; const eps = []; for (const p of j.plans) { const t = (p.key && keyPlan(p.key)) || (p.match && S.plans.find(x => ((x.code || '') + ' ' + x.name).replace(/\s/g, '').includes(p.match))); if (!t) continue; await S.store.savePlan(S.project.id, { ...t, grids: p.grids, ...(p.labels ? { labels: p.labels } : {}), ...(p.lines ? { lines: p.lines } : {}) }); n++; if (t.kind === 'elevation' || looksLikeElevation(p.labels || t.labels, t.name)) eps.push(t.id); }
    await X.reloadProject(); for (const id of eps) { const ep = S.plans.find(q => q.id === id); try { const r = await autoLinkElevation(ep, { quiet: true }); if (r.links.length) ne++; } catch (e) { console.warn(e); } } await X.reloadProject(); toast(`Grid bubbles added to ${n} plan${n === 1 ? '' : 's'}` + (ne ? `; ${ne} elevation sheet${ne === 1 ? '' : 's'} linked automatically` : ''), 6000); if (ne === 1) facePreview(S.plans.find(q => q.id === eps[0])); return;
  }
  if (j.type === 'elevlinks' && Array.isArray(j.plans)) {
    if (!S.project) return toast('Open the project first'); if (!can.admin()) return toast('Only a project admin can change plans');
    const keyPlan = k => S.plans.find(x => (k === 'AG' && /Block A/i.test(x.name) && /Ground/i.test(x.name)) || (k === 'AF' && /Block A/i.test(x.name) && /First/i.test(x.name)) || (k === 'BG' && /Block B/i.test(x.name) && /Ground/i.test(x.name)) || (k === 'BF' && /Block B/i.test(x.name) && /First/i.test(x.name)));
    let n = 0, missing = [];
    for (const ep of j.plans) { const t = S.plans.find(x => ((x.code || '') + ' ' + x.name).replace(/\s/g, '').includes(ep.match)); if (!t) { missing.push(ep.name || ep.match); continue; }
      const links = ep.links.map(l => { const fp = l.planId ? S.plans.find(x => x.id === l.planId) : keyPlan(l.planKey); return fp ? { ...l, planId: fp.id, planKey: undefined } : null; }).filter(Boolean);
      const { link, ...rest } = t; await S.store.savePlan(S.project.id, { ...rest, kind: 'elevation', face: ep.face || t.face || '', links }); n++; await X.reloadProject(); try { await X.remapElevationPins(t.id); } catch (e) {} }
    await X.reloadProject(); toast(n ? `Elevation links set on ${n} sheet${n === 1 ? '' : 's'}` + (missing.length ? '; not found: ' + missing.join(', ') : '') : 'No matching elevation sheet found. Upload ' + j.plans.map(p => p.name).join(', ') + ' as a plan first.', 7000); return;
  }
  if (j.type === 'planlines' && Array.isArray(j.plans)) {
    if (!S.project) return toast('Open the project first'); if (!can.admin()) return toast('Only a project admin can change plans');
    const findPlan = p => S.plans.find(x => x.id === p.key) || S.plans.find(x => p.key && ((p.key === 'AG' && /Block A/i.test(x.name) && /Ground/i.test(x.name)) || (p.key === 'AF' && /Block A/i.test(x.name) && /First/i.test(x.name)) || (p.key === 'BG' && /Block B/i.test(x.name) && /Ground/i.test(x.name)) || (p.key === 'BF' && /Block B/i.test(x.name) && /First/i.test(x.name)))) || S.plans.find(x => x.name === p.name || x.code === p.code);
    let n = 0; for (const p of j.plans) { const t = findPlan(p); if (!t) continue; await S.store.savePlan(S.project.id, { ...t, lines: p.lines }); n++; }
    await X.reloadProject(); toast(`Drawing lines added to ${n} plan${n === 1 ? '' : 's'}; boundaries now snap to the walls on those plans`, 6000); return;
  }
  if (j.type === 'renumber' && j.map) return importRenumber(j);
  if (j.type === 'project-archive' && j.project) { const m = await import('./restore.js'); return m.restoreDialog(j, X); }   // a handover pack's data file
  if (j.project && Array.isArray(j.plans) && j.plans.length && j.plans[0].img) return importProjectPack(j);
  const list = (Array.isArray(j) ? j : (j.defects || [])).filter(d => d && d.id);
  const fmN = ['assets', 'tasks', 'systems'].reduce((a, k) => a + ((j[k] || []).length), 0);
  if (!list.length && !fmN && !j.zones) return toast(`Nothing to import in that file (${file.name}${j.type ? ', type "' + j.type + '"' : ', no type'}). This app is on v${APP.version}; reload it and try again.`, 9000);
  const planIds = [...new Set(list.map(d => d.plan).filter(Boolean))];
  const guess = id => { const code = (j.plans || {})[id] || id; const p = S.plans.find(p => (p.name + ' ' + (p.code || '')).toLowerCase().includes(String(code).toLowerCase().replace(/ rev.*$/, ''))); return p ? p.id : ''; };
  modal(`<h2>Import${list.length ? ' ' + list.length + ' defects' : ''}${fmN ? ' and facility data' : ''}</h2>
  ${fmN && can.edit() ? `<div class="opt"><input type="checkbox" id="ijF" checked><label for="ijF">Facility data: ${(j.assets || []).length} assets and warranties, ${(j.tasks || []).length} maintenance tasks, ${(j.systems || []).length} specified systems (items already in the project with the same ID are replaced)</label></div>` : ''}
  ${planIds.length ? `<p class="note">Match the plans in the file to this project's plans so the pins land in the right place:</p><table class="t">${planIds.map(id => `<tr><td>${esc((j.plans || {})[id] || id)}</td><td><select data-pm="${esc(id)}"><option value="">(drop the pin)</option>${S.plans.map(p => `<option value="${esc(p.id)}" ${guess(id) === p.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></td></tr>`).join('')}</table>` : ''}
  <div class="opt"><input type="checkbox" id="ijUp" checked><label for="ijUp">Update items that already exist if the file's copy is newer</label></div>
  ${j.zones && can.admin() ? `<div class="opt"><input type="checkbox" id="ijZ" checked><label for="ijZ">Add the room boundaries in this file (${Object.values(j.zones).reduce((a, z) => a + z.length, 0)} boundaries for ${Object.keys(j.zones).length} plans). Plans that already have boundaries are left alone.</label></div>` : ''}
  <div class="act"><button id="ijX">Cancel</button><button class="go" id="ijGo">Import</button></div>`, true);
  $('ijX').onclick = closeModal;
  $('ijGo').onclick = async () => {
    const pm = {}; document.querySelectorAll('[data-pm]').forEach(s => pm[s.dataset.pm] = s.value); const upd = $('ijUp').checked;
    if ($('ijF') && $('ijF').checked) { const bb = busy('Importing facility data…'); try { for (const k of ['assets', 'tasks', 'systems']) if ((j[k] || []).length) await S.store.bulkSave(S.project.id, k, j[k]); if (j.project && can.admin()) { const keep = {}; ['pcDate', 'dnpMonths', 'cccDate', 'bwofDue', 'csNumber', 'iqp'].forEach(k => { if (j.project[k] && !S.project[k]) keep[k] = j.project[k]; }); if (Object.keys(keep).length) { await S.store.updateProject(S.project.id, keep); Object.assign(S.project, keep); } } bb.done(); toast('Facility data imported'); } catch (e) { bb.done(); toast('Facility import failed: ' + e.message, 6000); } }
    if ($('ijZ') && $('ijZ').checked) { let n = 0; for (const [code, zs] of Object.entries(j.zones)) { const p = S.plans.find(p => (p.name + ' ' + (p.code || '')).toLowerCase().includes(code.toLowerCase())); if (p && !(p.zones || []).length) { p.zones = zs.map(z => ({ ...z, id: uid() })); await S.store.savePlan(S.project.id, p); n++; } } if (n) toast(`Room boundaries added to ${n} plan${n > 1 ? 's' : ''}`); }
    const out = [];
    for (const d0 of list) {
      const ex = S.defects.find(x => x.id === d0.id); if (ex && (!upd || (d0.updated || '') <= (ex.updated || ''))) continue;
      const d = { ...d0 }; delete d.mm; delete d.transcript;
      if (d0.mm) { d.extRef = 'MM ' + d0.mm.ref; d.ext = { 'Report': d0.mm.report, 'Category': d0.mm.category, 'Location as recorded': d0.mm.space, 'Consultant status': d0.mm.mmStatus, 'Contractor response': d0.mm.contractor, 'Consultant comment': d0.mm.mmComment, 'QA': d0.mm.qa }; }
      d.plan = d0.plan ? (pm[d0.plan] || '') : ''; if (!d.plan) { d.x = null; d.y = null; }
      if (d.responsible === 'Miles Construction' && !S.project.responsible.includes('Miles Construction') && S.project.contractor) d.responsible = S.project.contractor;
      out.push(d);
    }
    await saveImported(out);
  };
}
async function saveImported(out) {
  if (!out.length) { closeModal(); return; }
  closeModal(); const b = busy(`Importing ${out.length} items…`); const pid = S.project.id;
  try {
    let n = 0;
    for (const d of out) { if (d.photos && d.photos.some(p => p.data)) { b.set(`Uploading photos for ${d.id} (${++n} of ${out.length})…`); const ph = []; for (const p of d.photos) { if (!p.data) { ph.push(p); continue; } const id = p.id || uid(), path = `projects/${pid}/photos/${d.id}/${id}.jpg`; ph.push({ id, path, url: await S.store.putFile(path, dataUrlToBlob(p.data)), t: p.t || new Date().toISOString(), by: p.src || 'Import' }); } d.photos = ph; } }
    b.set('Saving…'); await S.store.bulkCreate(pid, out, k => b.set(`Saving ${k} of ${out.length}…`));
    if (can.admin()) { const pre = S.project.idPrefix + '-'; const mx = Math.max(0, ...out.filter(d => d.id.startsWith(pre)).map(d => +d.id.slice(pre.length) || 0)); const cur = (await S.store.getProject(pid)).seq || 0; if (mx > cur) await S.store.updateProject(pid, { seq: mx }); }
    b.done(); toast(`Imported ${out.length} items`, 4000);
  } catch (e) { b.done(); console.error(e); toast('Import stopped: ' + e.message, 6000); }
}
function mapStatus(s) { s = String(s || '').toLowerCase(); if (/closed|complete|resolved|done/.test(s)) return 'Closed'; if (/ready|review/.test(s)) return 'Ready for review'; if (/progress|rectif|underway/.test(s)) return 'In progress'; if (/disput/.test(s)) return 'Disputed'; return 'Open'; }
function parseLoc(s) { const o = { block: '', unit: '', room: '' }; if (!s) return o; const b = /block\s*([A-Z0-9]+)/i.exec(s); if (b) o.block = b[1].toUpperCase(); const u = /unit\s*([A-Z]?\d+[A-Z]?)/i.exec(s); if (u) o.unit = u[1]; const rest = s.replace(/block\s*[A-Z0-9]+/ig, '').replace(/unit\s*[A-Z]?\d+[A-Z]?/ig, '').replace(/^[\s,-]+|[\s,-]+$/g, '').replace(/\s*-\s*/g, ' '); if (rest && !/^block/i.test(rest)) o.room = rest.trim(); return o; }
function toISO(v) { if (!v) return ''; if (/^\d{4}-\d{2}-\d{2}/.test(String(v))) return String(v).slice(0, 10); const d = new Date(v); if (!isNaN(d) && /\d{4}/.test(v)) return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); const m = /(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2,4})/.exec(v); if (m) return `${m[3].length === 2 ? '20' + m[3] : m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`; return ''; }
const TRADE_RX = [[/liqui|membrane|wrap|flashing|cavity|cladding|soffit/i, 'Cladding & envelope'], [/brick/i, 'Brick veneer'], [/joinery|window|glaz|sill/i, 'Windows & glazing'], [/roof|gutter|spouting|downpipe|butyl/i, 'Roofing & rainwater'], [/fire|passive|penetration|intumescent|sprinkler/i, 'Fire protection'], [/balustrade|handrail|stair/i, 'Balustrades & stairs'], [/electric|light|switch|power/i, 'Electrical'], [/plumb|drain|pipe|waste|shower|tap/i, 'Plumbing & drainage'], [/paint|stopping/i, 'Painting & finishes'], [/door|hardware|lock/i, 'Doors & hardware'], [/floor|vinyl|carpet|tile/i, 'Floor coverings'], [/gib|plasterboard|lining|ceiling/i, 'Linings & ceilings'], [/deck|concrete|slab|steel|timber|framing|structural|bracing/i, 'Structure'], [/landscap|paving|fence|retaining/i, 'External works'], [/vent|fan|heat pump|mechanical/i, 'Mechanical & ventilation']];
function guessTrade(s) { for (const [re, t] of TRADE_RX) if (re.test(s) && S.project.trades.includes(t)) return t; return S.project.trades[0]; }

/* ================================================================ Gemini settings */
export function aiSettings(msg) {
  const a = can.admin(), h = S.ai || {};
  modal(`<h2>AI interpreter</h2><p class="note">The project helper uses Claude when the helper has a CLAUDE_KEY, with Gemini as the backup. Test shows which one answered.</p>${msg ? `<p class="note" style="color:#b00000">${esc(msg)}</p>` : ''}
  <h3 class="sec">For everyone on this project${a ? '' : ' (set by the project admin)'}</h3>
  <p class="note">Recommended: a Google Apps Script helper holds the Gemini key, so it is never on anyone's device (see helper/Code.gs in the GitHub repo). Helper version 5 and later checks each person's sign-in and role on this project, so it needs no key: once your helper is updated and Test works, empty the Helper key and Admin key boxes and press Save, so no key is left in the project data.</p>
  ${a ? '<p class="note"><a href="#" id="aiCopy">Use the helper already set up on another of my projects</a></p><div id="aiCopyL"></div>' : ''}
  <div class="grid"><label class="f">Helper web address<input id="aiU" value="${esc(h.helperUrl || '')}" ${a ? '' : 'disabled'} placeholder="https://script.google.com/macros/s/…/exec"></label><label class="f">Helper key<input id="aiK" type="password" value="${esc(h.helperKey || '')}" ${a ? '' : 'disabled'}></label></div>
  ${a ? `<div class="grid"><label class="f">Admin key (admins only)<input id="aiAK" type="password" value="${esc((S.aiAdmin || {}).adminKey || '')}" placeholder="the ADMIN_KEY script property"></label><p class="note" style="margin:22px 0 0">Needed for the helper's admin jobs: linking the register sheet, summary and digest emails, sending invitations. Contractors' devices never receive it.</p></div>` : ''}
  <h3 class="sec">Which AI${a ? '' : ' (set by the project admin)'}</h3>
  <div class="grid"><label class="f">Model<select id="aiMod" ${a ? '' : 'disabled'}>${[['', 'Default (Claude Opus 5.5)'], ['claude-opus-5-5', 'Claude Opus 5.5 (most capable)'], ['claude-sonnet-5-5', 'Claude Sonnet 5.5 (balanced)'], ['claude-haiku-5-5', 'Claude Haiku 5.5 (fastest, cheapest)'], ['gemini', 'Gemini only']].map(o => `<option value="${o[0]}" ${(h.model || '') === o[0] ? 'selected' : ''}>${o[1]}</option>`).join('')}</select></label>
  <label class="f">Effort<select id="aiEff" ${a ? '' : 'disabled'}>${[['', 'Model default'], ['low', 'Low (quickest)'], ['medium', 'Medium'], ['high', 'High'], ['xhigh', 'Extra high'], ['max', 'Maximum (slowest)']].map(o => `<option value="${o[0]}" ${(h.effort || '') === o[0] ? 'selected' : ''}>${o[1]}</option>`).join('')}</select></label></div>
  <p class="note">Higher effort and bigger models give more careful answers but are slower and use the monthly API credit faster. Effort applies to Claude only. If Claude cannot answer, Gemini steps in.</p>
  <h3 class="sec">Just for me, on this device</h3>
  <div class="grid"><label class="f">Personal Gemini API key (used only if no helper is set)<input id="aiP" type="password" value="${esc(S.local.geminiKey || '')}" placeholder="AIza…"></label><label class="f">Model<input id="aiM" value="${esc(S.local.geminiModel || 'gemini-3.6-flash')}"></label></div>
  <div class="opt"><input type="checkbox" id="aiA" ${S.local.autoAI === false ? '' : 'checked'}><label for="aiA">Interpret automatically when I stop dictating</label></div>
  <div class="act"><button id="aiT">Test</button><button id="aiX">Close</button><button class="go" id="aiOk">Save</button></div>`);
  const grab = async () => { S.local.geminiKey = $('aiP').value.trim(); S.local.geminiModel = $('aiM').value.trim() || 'gemini-3.6-flash'; S.local.autoAI = $('aiA').checked; saveLocal(); if (a) { const v = { helperUrl: $('aiU').value.trim(), helperKey: $('aiK').value.trim(), model: $('aiMod').value, effort: $('aiEff').value }; await S.store.setPrivate(S.project.id, v); S.ai = v; if ($('aiAK')) { const ak = { adminKey: $('aiAK').value.trim() }; await S.store.setPrivate(S.project.id, ak, 'admin'); S.aiAdmin = ak; } } };
  $('aiX').onclick = closeModal;
  if ($('aiCopy')) $('aiCopy').onclick = async e => { e.preventDefault(); const box = $('aiCopyL'); box.innerHTML = '<p class="note">Looking…</p>'; let L = []; try { L = (await S.store.listProjects()).filter(p => p.id !== S.project.id); } catch (x) {}
    const got = []; for (const p of L) { const v = await S.store.getPrivate(p.id); if (v && v.helperUrl) got.push({ p, v, ak: await S.store.getPrivate(p.id, 'admin') }); }
    box.innerHTML = got.length ? got.map((g, i) => `<p class="note"><button class="btn2" data-cp="${i}">Copy from ${esc(g.p.name || g.p.id)}</button> <span class="muted">${esc(g.v.model || 'default model')}</span></p>`).join('') : '<p class="note">None of your other projects has a helper set up.</p>';
    box.querySelectorAll('[data-cp]').forEach(b => b.onclick = () => { const g = got[+b.dataset.cp]; $('aiU').value = g.v.helperUrl || ''; $('aiK').value = g.v.helperKey || ''; $('aiMod').value = g.v.model || ''; $('aiEff').value = g.v.effort || ''; if ($('aiAK') && g.ak && g.ak.adminKey) $('aiAK').value = g.ak.adminKey; box.innerHTML = '<p class="note">Copied from ' + esc(g.p.name || '') + '. Press Test, then Save.</p>'; }); };
  $('aiOk').onclick = async () => { try { await grab(); closeModal(); toast('Saved'); } catch (e) { toast(e.message); } };
  $('aiT').onclick = async () => { try { await grab(); toast('Testing…'); const t = await aiCall('Reply with JSON {"ok":true}'); toast(/ok/.test(t) ? 'Working: answered by ' + (aiCall.last && aiCall.last.via === 'claude' ? 'Claude (' + aiCall.last.model + (aiCall.last.effort ? ', effort ' + aiCall.last.effort : '') + ')' : 'Gemini' + (aiCall.last && aiCall.last.fallback ? ', because Claude said: ' + aiCall.last.fallback.slice(0, 80) : '')) : 'Unexpected reply: ' + String(t).slice(0, 80), 6000); } catch (e) { toast(e.message === 'nokey' ? 'Add a helper or a personal key first' : e.message, 5000); } };
}

/* ================================================================ one-drop project pack */
// A project pack holds everything: settings and logo, plans with images and room boundaries, defects with photos, FM data.
// One-off unit renumbering pack: { type:'renumber', id, title, map:{old:new}, project:{address…}, plans:[{key|code|name, img}] }
export async function importRenumber(j) {
  if (!S.project) return toast('Open the project first, then drop the renumbering file');
  if (!can.admin()) return toast('Only a project admin can renumber units');
  const done = (S.project.renumbered || []).includes(j.id);
  const map = j.map, keys = Object.keys(map), changed = keys.filter(k => map[k] !== k);
  const findPlan = p => S.plans.find(x => x.id === p.key || (p.key && (x.code || '').startsWith(p.key)) || x.code === p.code || x.name === p.name) || S.plans.find(x => p.key && ((p.key === 'AG' && /Block A/i.test(x.name) && /Ground/i.test(x.name)) || (p.key === 'AF' && /Block A/i.test(x.name) && /First/i.test(x.name)) || (p.key === 'BG' && /Block B/i.test(x.name) && /Ground/i.test(x.name)) || (p.key === 'BF' && /Block B/i.test(x.name) && /First/i.test(x.name))));
  const plans = (j.plans || []).map(p => ({ p, target: findPlan(p) }));
  const cnt = (list, f) => list.filter(f).length;
  const nDef = cnt(S.defects, d => d.unit && map[d.unit] && map[d.unit] !== d.unit);
  const nZone = S.plans.reduce((a, pl) => a + cnt(pl.zones || [], z => z.unit && map[z.unit] && map[z.unit] !== z.unit), 0);
  modal(`<h2>${esc(j.title || 'Renumber units')}</h2>
  ${done ? '<p class="note"><b>This renumbering has already been applied to this project.</b> Applying it again would swap the numbers back, so it is blocked.</p>' : ''}
  <p>${changed.length} unit numbers change (${keys.length - changed.length} stay the same). ${j.note ? esc(j.note) : ''}</p>
  <details><summary>Show the mapping</summary><table class="t"><tr><th>Was</th><th>Becomes</th></tr>${changed.sort((a, b) => +a - +b).map(k => `<tr><td>Unit ${esc(k)}</td><td>Unit ${esc(map[k])}</td></tr>`).join('')}</table></details>
  <p>This will update: ${nZone} room boundaries, ${nDef} defects${plans.length ? `, ${plans.filter(x => x.target).length} of ${plans.length} plan images` : ''}, plus assets, tasks and documents that name a unit${j.project && j.project.address ? `, and the project address (${esc(j.project.address)})` : ''}. Each changed defect gets a history line and keeps its old number for reference.</p>
  ${plans.filter(x => !x.target).length ? `<p class="note">Could not match plan(s): ${plans.filter(x => !x.target).map(x => esc(x.p.name || x.p.key)).join(', ')}. Their images will be skipped.</p>` : ''}
  <p class="note" id="rnSt"></p><div class="act"><button id="rnX">Cancel</button>${done ? '' : '<button class="go" id="rnGo">Apply renumbering</button>'}</div>`);
  $('rnX').onclick = closeModal;
  if ($('rnGo')) $('rnGo').onclick = async () => {
    $('rnGo').disabled = true; const st = t => $('rnSt').textContent = t; const pid = S.project.id, when = new Date().toISOString();
    const hist = (o, n) => ({ t: when, who: S.user.name || S.user.email, txt: `Unit renumbered ${o} → ${n} (${j.title || 'renumbering'})` });
    try {
      // 1. plans: zones and images
      for (const pl of S.plans) {
        const z = (pl.zones || []).map(x => (x.unit && map[x.unit]) ? { ...x, unit: map[x.unit], unitOld: x.unit } : x);
        const patch = { ...pl, zones: z }; const src = plans.find(x => x.target === pl);
        if (src && src.p.img) { st(`Uploading new image for ${pl.name}…`); const path = `projects/${pid}/plans/${uid()}.jpg`; patch.img = await S.store.putFile(path, dataUrlToBlob(src.p.img)); patch.path = path; patch.imgOld = pl.img; }
        st(`Saving ${pl.name}…`); await S.store.savePlan(pid, patch);
      }
      // 2. defects
      let n = 0; const todo = S.defects.filter(d => d.unit && map[d.unit] && map[d.unit] !== d.unit);
      for (const d of todo) { st(`Updating defects ${++n} of ${todo.length}…`); await S.store.updateDefect(pid, d.id, { unit: map[d.unit], unitOld: d.unit, updated: when }, [hist(d.unit, map[d.unit])]); }
      // 3. FM collections
      for (const coll of ['assets', 'tasks', 'docs', 'systems']) {
        let off = null; const items = await new Promise(res => { off = S.store.watchColl(pid, coll, L => res(L), () => res([])); }); if (off) off();
        const t2 = items.filter(x => x.unit && map[x.unit] && map[x.unit] !== x.unit); let m = 0;
        for (const x of t2) { st(`Updating ${coll} ${++m} of ${t2.length}…`); await S.store.patchItem(pid, coll, x.id, { unit: map[x.unit], unitOld: x.unit }); }
      }
      // 4. project
      const pp = { renumbered: [...(S.project.renumbered || []), j.id], renumberMap: map, ...(j.project || {}) };
      await S.store.updateProject(pid, pp);
      st('Done'); closeModal(); toast('Units renumbered', 5000); await X.reloadProject();
    } catch (e) { console.error(e); st(''); toast('Stopped: ' + e.message + '. Drop the file again to continue; it will not double-apply what is already done.', 9000); $('rnGo').disabled = false; }
  };
}
// Pull the straight lines out of a vector PDF page (walls, grids) so boundaries can snap to them. Returns a flat
// normalised array [x0,y0,x1,y1,…] of the longest segments. Scanned PDFs have no vectors and return [].
// Grid bubble labels (AA, AB, 1, 2…) with their positions, from the page text. Lets elevations be linked to plans automatically.
// Text on the sheet, joined into lines: items on one baseline with small gaps become one label. Used for grid bubbles
// (which some CAD exports write one letter at a time) and for drawing titles and level markers on elevation sheets.
export async function extractPdfText(pg, v1) {
  const tc = await pg.getTextContent(), W = v1.width, H = v1.height, vb = pg.view, items = [];
  for (const it of tc.items) { const t = (it.str || ''); if (!t.trim()) continue; const h = Math.abs(it.transform[3]) || Math.abs(it.transform[1]) || it.height || 6; const x0 = (it.transform[4] - vb[0]) / W, y = 1 - (it.transform[5] - vb[1]) / H, w = (it.width || 0) / W; if (x0 < -0.01 || x0 > 1.01 || y < -0.01 || y > 1.01) continue; items.push({ t, x0, x1: x0 + w, y, h: h / H, rot: Math.abs(it.transform[1]) > Math.abs(it.transform[0]) }); }
  items.sort((a, b) => (a.y - b.y) || (a.x0 - b.x0));
  const lines = [];
  for (const it of items) { if (it.rot) continue; const L = lines[lines.length - 1]; if (L && Math.abs(L.y - it.y) < Math.max(0.002, L.h * 0.5) && it.x0 - L.x1 < Math.max(0.004, L.h * 1.2) && it.x0 >= L.x1 - 0.004) { L.t += (it.x0 - L.x1 > L.h * 0.25 && !/\s$/.test(L.t) && !/^\s/.test(it.t) ? ' ' : '') + it.t; L.x1 = Math.max(L.x1, it.x1); } else lines.push({ t: it.t, x0: it.x0, x1: it.x1, y: it.y, h: it.h }); }
  return lines.map(l => ({ t: l.t.replace(/\s+/g, ' ').trim(), x: +((l.x0 + l.x1) / 2).toFixed(4), y: +(l.y - l.h / 2).toFixed(4) })).filter(l => l.t);
}
export async function extractPdfGrids(pg, v1) {
  const lines = await extractPdfText(pg, v1);
  return lines.filter(l => Faces.GRID_RE.test(l.t)).map(l => ({ l: l.t, x: l.x, y: l.y })).slice(0, 300);
}
// Labels worth keeping from a sheet: drawing titles, level markers and floor names (not the whole notes column).
export async function extractPdfLabels(pg, v1) {
  const lines = await extractPdfText(pg, v1);
  return lines.filter(l => /elevation|section|floor plan|roof plan|site plan/i.test(l.t) || /^(RL|FFL|FL)?\s*\d{1,3}[.,]\d{3}$/i.test(l.t) || /^(ground|first|second|third|fourth|lower|upper)\s*(floor|level)?$|^level\s*\d+$|^L\d$/i.test(l.t)).slice(0, 200);
}
export async function extractPdfLines(pg, pdfjs, v1) {
  const ops = await pg.getOperatorList(), OPS = pdfjs.OPS, W = v1.width, H = v1.height, vb = pg.view;
  const segs = []; let m = [1, 0, 0, 1, 0, 0]; const stack = [];
  const mul = (a, b) => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];
  const tp = (x, y) => { const px = m[0] * x + m[2] * y + m[4], py = m[1] * x + m[3] * y + m[5]; return [(px - vb[0]) / W, 1 - (py - vb[1]) / H]; };
  const add = (a, b) => { const d = Math.hypot((a[0] - b[0]) * W, (a[1] - b[1]) * H); if (d > 6) segs.push({ d, s: [a[0], a[1], b[0], b[1]] }); };
  for (let i = 0; i < ops.fnArray.length; i++) {
    const fn = ops.fnArray[i], ar = ops.argsArray[i];
    if (fn === OPS.save) stack.push(m); else if (fn === OPS.restore) m = stack.pop() || m; else if (fn === OPS.transform) m = mul(m, ar);
    else if (fn === OPS.constructPath) {
      const [subOps, coords] = ar; let k = 0, cur = null, start = null;
      for (const o of subOps) {
        if (o === OPS.moveTo) { cur = start = tp(coords[k], coords[k + 1]); k += 2; }
        else if (o === OPS.lineTo) { const q = tp(coords[k], coords[k + 1]); k += 2; if (cur) add(cur, q); cur = q; }
        else if (o === OPS.rectangle) { const x = coords[k], y = coords[k + 1], w = coords[k + 2], h = coords[k + 3]; k += 4; const a = tp(x, y), b = tp(x + w, y), c = tp(x + w, y + h), d = tp(x, y + h); add(a, b); add(b, c); add(c, d); add(d, a); cur = start = a; }
        else if (o === OPS.curveTo) k += 6; else if (o === OPS.curveTo2 || o === OPS.curveTo3) k += 4; else if (o === OPS.closePath) { if (cur && start) add(cur, start); cur = start; }
      }
    }
  }
  segs.sort((a, b) => b.d - a.d);
  return segs.slice(0, 4000).flatMap(x => x.s.map(v => +v.toFixed(4)));
}
export async function importProjectPack(j) {
  if (!S.sup && !S.project) return toast('Only a system administrator can create a project from a pack');
  const pr = j.project; let existing = S.project && S.project.name === pr.name ? S.project : null;
  if (!existing) { try { existing = (await S.store.listProjects()).find(p => p.name === pr.name) || null; } catch (e) {} }
  modal(`<h2>Set up ${esc(pr.name)}</h2><p>This pack contains: project settings${pr.clientLogo ? ' and client logo' : ''}, ${j.plans.length} plans with ${j.plans.reduce((a, p) => a + (p.zones || []).length, 0)} room boundaries, ${(j.defects || []).length} defects${(j.defects || []).some(d => (d.photos || []).length) ? ' with photos' : ''}, ${(j.assets || []).length} assets, ${(j.tasks || []).length} maintenance tasks and ${(j.systems || []).length} specified systems.</p>
  <p class="note">${existing ? 'A project with this name already exists, so the pack will be loaded into it (plans and items already there with the same IDs are replaced).' : 'A new project will be created and you will be its admin.'} Allow a few minutes: the plans and photos are uploaded to storage.</p>
  <p class="note" id="ppSt"></p><div class="act"><button id="ppX">Cancel</button><button class="go" id="ppGo">Set up project</button></div>`);
  $('ppX').onclick = closeModal;
  $('ppGo').onclick = async () => {
    $('ppGo').disabled = true; const st = t => $('ppSt').textContent = t;
    try {
      let pid;
      if (existing) { pid = existing.id; const { contacts, ...rest } = pr; await S.store.updateProject(pid, rest); }
      else { st('Creating the project…'); pid = await S.store.createProject(pr); }
      const planMap = {};
      for (const [i, p] of j.plans.entries()) {
        st(`Uploading plan ${i + 1} of ${j.plans.length}: ${p.name}…`);
        const id = uid(), path = `projects/${pid}/plans/${id}.jpg`; const img = await S.store.putFile(path, dataUrlToBlob(p.img));
        await S.store.savePlan(pid, { id, name: p.name, code: p.code || '', block: p.block || '', level: p.level || '', w: p.w, h: p.h, img, path, order: i, zones: (p.zones || []).map(z => ({ ...z, id: uid() })) });
        planMap[p.key || p.code || p.name] = id;
      }
      for (const k of ['assets', 'tasks', 'systems']) if ((j[k] || []).length) { st(`Saving ${k}…`); await S.store.bulkSave(pid, k, j[k]); }
      const defs = (j.defects || []).map(d0 => { const d = { ...d0 }; delete d.mm; delete d.transcript; if (d0.mm) { d.extRef = 'MM ' + d0.mm.ref; d.ext = { 'Report': d0.mm.report, 'Category': d0.mm.category, 'Location as recorded': d0.mm.space, 'Consultant status': d0.mm.mmStatus, 'Contractor response': d0.mm.contractor, 'Consultant comment': d0.mm.mmComment, 'QA': d0.mm.qa }; } d.plan = d0.plan ? (planMap[d0.plan] || '') : ''; if (!d.plan) { d.x = null; d.y = null; } return d; });
      let n = 0;
      for (const d of defs) { if ((d.photos || []).some(p => p.data)) { st(`Uploading photos for ${d.id} (${++n} of ${defs.length})…`); const ph = []; for (const p of d.photos) { if (!p.data) { ph.push(p); continue; } const id = p.id || uid(), path = `projects/${pid}/photos/${d.id}/${id}.jpg`; ph.push({ id, path, url: await S.store.putFile(path, dataUrlToBlob(p.data)), t: p.t || new Date().toISOString(), by: p.src || 'Import' }); } d.photos = ph; } }
      if (defs.length) { st('Saving defects…'); await S.store.bulkCreate(pid, defs, k => st(`Saving defects ${k} of ${defs.length}…`)); }
      st('Done'); closeModal(); toast(`${pr.name} is set up`, 5000);
      await X.openProject(pid);
    } catch (e) { console.error(e); st(''); toast('Set-up stopped: ' + e.message + '. Drop the file again to continue; items already saved are replaced, not duplicated.', 9000); $('ppGo').disabled = false; }
  };
}
