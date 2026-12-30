// Resero Site - main app: sign in, projects, workspace, defect editor.
import { createStore, createSandbox, isDemo } from './store.js';
import * as Faces from './faces.js';
import { APP, STATUS_COLOURS as SCOL, ROLES, ROLE_HELP } from './config.js';
import { S, can, partRole, mayUse, myScope, domainOf, withDefaults, unitList, saveLocal, sevLabel, isMajor, sevDefault, sevMatch, sevCode, selfClose } from './state.js';
import { addWorkDays, autoFitAll, $, esc, toast, modal, closeModal, busy, confirmBox, compressImage, opts, uid, todayISO, nzDate, dataUrlToBlob, nzDT, stamp, isMobile, natural, safeName, deliver, loadImage, locate, dismissModal, askDiscard, saveImage, dayOf } from './util.js';
import { PlanView } from './planview.js';
import { dictate, stopDictation, holdToTalk, aiCall, aiPrompt, tooVerbatim } from './ai.js';
import { newPhoto, uploadPhotos, uploadFiles, flushOutbox, pendingUrl, markup, initMarkup, outboxCount } from './photos.js';
import { buildPcReport, PC_SECTIONS, PC_NOTE, buildUnitSheets, buildRegisterXlsx, buildPdf, buildXlsx, buildCsv, buildZip, buildEvidenceXlsx, evidenceRefs, locText, pinLabel, setProjectCtx } from './exports.js';
import * as Admin from './admin.js';
import * as FM from './fm.js';
import * as SF from './sitefind.js';
import * as Sub from './submit.js';
import { initDrop } from './dnd.js';
import { COMMENT_SKILL } from './skills.js';
import { pdfDigest } from './docview.js';
import { helpDialog, siteCheck } from './help.js';
import * as Nav from './nav.js';
import * as Tick from './ticksheet.js';
import * as Sync from './sheetsync.js';
import * as Placer from './placer.js';
import { installDialog, maybeNag, canInstall } from './install.js';
import { typicalList, templateFrom } from './typicals.js';
import * as Search from './search.js';
import * as Setup from './setup.js';
import * as Try from './tryit.js';
import * as Clock from './timer.js';
import * as Mail from './mailout.js';
// The new app (next.html) runs on this same code and draws its own screens: it sets these, the current app leaves them empty.
export const HOOK = S.hook = S.hook || {};
const HOME = location.origin + location.pathname.replace(/next(\.html)?$/, '');   // links people share always point at the main address
export const SURFACES = ['Floor', 'Wall', 'Ceiling', 'Exterior cladding', 'Roof', 'Joinery', 'Services'];

let PV;                // plan viewer
export const planView = () => PV;
export const newId = uid;
const urlCache = {};   // resolved image URLs
// Every plan, ceiling, framing and elevation image is copied to the phone in the background when a project opens,
// so switching between them works with poor or no reception. The service worker keeps them; already-kept ones are skipped.
const KEPT = new Set();
export async function keepPlansOnPhone(loud) {
  const urls = new Set(), walk = o => { if (!o || typeof o !== 'object') return; for (const [k, v] of Object.entries(o)) { if (typeof v === 'string' && /^(img|image|url|src|thumb|pdfImg)$/i.test(k) && v) urls.add(v); else if (v && typeof v === 'object') walk(v); } };
  (S.plans || []).forEach(walk); const todo = [...urls].filter(u => !KEPT.has(u)); if (!todo.length) { if (loud) toast('All ' + urls.size + ' plan images are already saved on this device'); return; }
  try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) {}
  let ok = 0, bad = 0; const one = async u => { try { const r = await imgUrl(u); if (r && !r.startsWith('data:')) { const res = await fetch(r, { mode: 'no-cors' }); if (res.type !== 'opaque' && !res.ok) throw 0; await res.blob(); } KEPT.add(u); ok++; } catch (e) { bad++; } };
  if (loud) toast('Saving ' + todo.length + ' plan images to this device…', 4000);
  for (let i = 0; i < todo.length; i += 3) await Promise.all(todo.slice(i, i + 3).map(one));
  if (loud || bad) toast(bad ? `Saved ${ok} plan images to this device; ${bad} could not load (poor reception). They will be tried again next time.` : `All ${ok + (urls.size - todo.length)} plan images are saved on this device`, 6000);
}
export async function imgUrl(u) { if (!u) return ''; if (urlCache[u]) return urlCache[u]; return (urlCache[u] = await S.store.resolveUrl(u)); }
// does an image actually load (a stale storage link gives 403 and a blank plan)
const imgOk = u => !u ? Promise.resolve(false) : /^(data|blob):/.test(u) ? Promise.resolve(true) : new Promise(res => { const i = new Image(), t = setTimeout(() => res(true), 8000); i.onload = () => { clearTimeout(t); res(true); }; i.onerror = () => { clearTimeout(t); res(navigator.onLine ? false : true); }; i.src = u; });
async function fixPlanLink(p, key, nu) { try { if (key === 'floor') p.img = nu; else { const v = (p.views || []).find(x => x.key === key); if (!v) return; v.img = nu; } if (can.admin()) await S.store.savePlan(S.project.id, p); } catch (e) { console.warn('plan link not saved', e); } }
export async function photoSrc(p) { if (p.data) return p.data; if (p.pending) return await pendingUrl(p.id); return p.url ? await imgUrl(p.url) : ''; }

/* ================================================================ screens */
function show(id) { if (HOOK.show) HOOK.show(id); document.querySelectorAll('.screen').forEach(s => s.classList.toggle('on', s.id === id)); $('fab').style.display = id === 'scrWork' && can.raise() ? '' : 'none'; }

async function boot() {
  initMarkup();
  try { S.store = await createStore(); }
  catch (e) { console.error(e); document.body.innerHTML = '<p style="padding:20px">The app could not start: ' + esc(e.message) + '</p>'; return; }
  if (isDemo()) document.title = 'Resero Site (demo)';
  $('sGoogle').onclick = async () => { try { await S.store.signInGoogle(); } catch (e) { $('sMsg').textContent = friendly(e); } };
  const sEm = () => { const e = $('sEmail').value.trim().toLowerCase(); if (!/^\S+@\S+\.\S+$/.test(e)) { $('sMsg').textContent = 'Enter your email address first.'; $('sEmail').focus(); return ''; } return e; };
  const sPw = () => { const p = $('sPw').value; if (p.length < 8) { $('sMsg').textContent = 'Use a password of at least 8 characters.'; $('sPw').focus(); return ''; } return p; };
  const sBusy = (on, msg) => { ['sPwGo', 'sGoogle'].forEach(id => $(id).disabled = on); $('sMsg').textContent = msg || ''; };
  $('sPwGo').onclick = async () => { const e = sEm(), p = e && sPw(); if (!p) return; sBusy(true, 'Signing in…'); try { await S.store.signInPassword(e, p); } catch (x) { sBusy(false, friendly(x)); } };
  $('sPw').onkeydown = ev => { if (ev.key === 'Enter') $('sPwGo').click(); };
  $('sPwNew').onclick = async ev => { ev.preventDefault(); const e = sEm(), p = e && sPw(); if (!p) return; sBusy(true, 'Creating your password…'); try { await S.store.createPassword(e, p); } catch (x) { sBusy(false, friendly(x)); } };
  $('sPwForgot').onclick = async ev => { ev.preventDefault(); const e = sEm(); if (!e) return; sBusy(true, 'Sending…'); try { await S.store.resetPassword(e); sBusy(false, 'Password reset email sent to ' + e + '. Open the link, set a new password, then sign in here.'); } catch (x) { sBusy(false, friendly(x)); } };
  let linkT = 0;
  $('sLink').onclick = async ev => { ev.preventDefault(); const e = sEm(); if (!e) return; if (Date.now() - linkT < 60000) { $('sMsg').textContent = 'A link was sent less than a minute ago. Check your inbox (and junk folder) before asking for another.'; return; } sBusy(true, 'Sending the link…'); try { await S.store.sendLink(e); linkT = Date.now(); sBusy(false, ''); $('sMsg').innerHTML = '<b>Sent to ' + esc(e) + '.</b> Open the email <b>on this phone</b> and tap the link. It can take a minute to arrive; check junk if not.'; } catch (x) { sBusy(false, friendly(x)); } };
  show('scrSign');
  // an invitation link (?join=…&k=…): keep it until they have signed in, and tell them which address to use
  try { const q = new URLSearchParams(location.search); if (q.get('join') && q.get('k')) { localStorage.setItem('rd-join', JSON.stringify({ pid: q.get('join'), key: q.get('k'), role: q.get('r') || '', email: (q.get('e') || '').toLowerCase(), at: Date.now() })); history.replaceState(null, '', location.pathname); } } catch (e) {}
  const pendingJoin = () => { try { const j = JSON.parse(localStorage.getItem('rd-join') || 'null'); return j && Date.now() - j.at < 30 * 864e5 ? j : null; } catch (e) { return null; } };
  { const j = pendingJoin(); if (j && $('sMsg')) { $('sMsg').innerHTML = `<b>You have been invited.</b> Sign in with Google, or choose "First time? Create a password", using <b>${esc(j.email || 'the address the invitation was sent to')}</b>. You are added straight away.`; if (j.email && $('sEmail')) $('sEmail').value = j.email; } }
  try { await S.store.completeLink(); } catch (e) { $('sMsg').textContent = friendly(e); }
  S.store.onAuth(async u => {
    S.user = u;
    if (!u) { Clock.init(null); cleanupProject(); show('scrSign'); $('signChecking').style.display = 'none'; $('signForm').style.display = ''; return; }
    S.sup = await S.store.isSuper(); S.store.getLibrary('typicals').then(L => { S.lib = L; }); Clock.init(u);
    try { const n = await S.store.claimInvites(); if (n) toast('You have been added to ' + n + ' project' + (n > 1 ? 's' : '')); } catch (e) { console.warn(e); }
    const j = pendingJoin();
    if (j && S.store.joinWithKey) {
      if (j.email && j.email !== String(u.email || '').toLowerCase()) toast(`That invitation was for ${j.email}, but you are signed in as ${u.email}. Sign out and sign in with ${j.email}.`, 12000);
      else { try { await S.store.joinWithKey(j.pid, j.key, j.role); localStorage.removeItem('rd-join'); toast('You have joined the project. Welcome.', 6000); if (await openProject(j.pid, true)) return; }
        catch (e) { console.warn('join', e); if (/permission/i.test(e.message || e.code || '')) { localStorage.removeItem('rd-join');
          let mine = false; try { mine = (await S.store.listProjects()).some(x => x.id === j.pid); } catch (x) {}
          if (mine) { if (await openProject(j.pid, true)) return; } else toast('That invitation link has been replaced or used already. Ask for the invitation to be sent again.', 10000); } } }
    }
    const lp = linkProject();
    if (lp) { let mine = false; try { mine = (await S.store.listProjects()).some(x => x.id === lp); } catch (x) {} if (mine && (await openProject(lp, true))) return; if (!mine) toast('That link is for a project you have not been added to. Ask Resero for access.', 9000); }
    const last = S.local.lastProject;
    if (last && (await openProject(last, true))) return;
    showProjects();
  });
  let syncT = 0; addEventListener('rd-sync-error', e => { if (Date.now() - syncT < 10000) return; syncT = Date.now(); const m = (e.detail && e.detail.message) || ''; toast('A change could not sync to the cloud: ' + (/(permission|insufficient)/i.test(m) ? 'you do not have permission for that item' : m.slice(0, 120)), 7000); });
  addEventListener('online', () => { netbar(); flushOutbox().then(processPendingAI); }); addEventListener('offline', netbar); setInterval(() => processPendingAI(), 45000);
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
  setTimeout(checkUpdate, 8000); setInterval(checkUpdate, 5 * 60000); addEventListener('online', () => setTimeout(checkUpdate, 3000));
  wire();
}
// Installed apps have no pull-to-refresh: look for a newer version and offer a one-tap reload.
let updateShown = false;
async function checkUpdate() {
  if (!navigator.onLine || updateShown || isDemo()) return;
  try {
    const t = await (await fetch('js/config.js?u=' + Date.now(), { cache: 'no-store' })).text(); const m = /version:\s*'([^']+)'/.exec(t);
    if (m && m[1] !== APP.version) { updateShown = true; if (HOOK.update) return HOOK.update(reloadApp); const b = $('netbar'); b.innerHTML = `New version ${esc(m[1])} available · <b>tap to update</b>`; b.classList.add('show'); b.style.background = '#1c7c54'; b.onclick = reloadApp; }
  } catch (e) {}
}
export async function reloadApp() {
  try { const r = await navigator.serviceWorker.getRegistration(); if (r) { await r.update(); await new Promise(res => setTimeout(res, 1200)); } } catch (e) {}
  try { const ks = await caches.keys(); await Promise.all(ks.filter(k => k.startsWith('resero-defects') && k !== 'resero-defects-img2').map(k => caches.delete(k))); } catch (e) {}
  location.reload();
}
/* ---- bulk actions: pick several items, then accept, reopen, set status or responsible with one comment ---- */
function bulkBar() { const b = $('bulkbar'); if (!S.bulk) { b.classList.remove('show'); return; } b.classList.add('show'); $('bulkN').textContent = S.bulk.size + ' selected'; b.querySelectorAll('[data-b]').forEach(x => x.disabled = !S.bulk.size); }
function bulkToggle() { S.bulk = S.bulk ? null : new Set(); $('bSel').classList.toggle('on', !!S.bulk); filtersDirty = true; render(); bulkBar(); }
async function bulkAction(kind) {
  const ids = [...S.bulk]; if (!ids.length) return;
  const title = { close: 'Accept and close', reopen: 'Reopen and send back', status: 'Set status', resp: 'Set responsible' }[kind];
  modal(`<h2>${title} · ${ids.length} item${ids.length > 1 ? 's' : ''}</h2>
    ${kind === 'status' ? `<label class="f">Status<select id="bkV">${opts(S.project.statuses, '')}</select></label>` : ''}
    ${kind === 'resp' ? `<label class="f">Responsible<select id="bkV">${opts(S.project.responsible || [], '')}</select></label>` : ''}
    <label class="f">Comment${kind === 'reopen' ? ' (required: what still needs doing)' : ''}<textarea id="bkC" style="min-height:60px"></textarea></label>
    ${can.edit() ? `<label class="f small">On behalf of<select id="bkFor"><option value="">Myself</option>${peopleList().map(n => `<option>${esc(n)}</option>`).join('')}</select></label>` : ''}
    <p class="note" id="bkSt"></p><div class="act"><button id="bkX">Cancel</button><button class="go" id="bkGo">${title}</button></div>`);
  $('bkX').onclick = closeModal;
  $('bkGo').onclick = async () => {
    const c = $('bkC').value.trim(), v = $('bkV') ? $('bkV').value : ''; if (kind === 'reopen' && !c) { toast('Add a comment first'); return; } if ((kind === 'status' || kind === 'resp') && !v) { toast('Choose a value'); return; }
    $('bkGo').disabled = true; const who = ($('bkFor') && $('bkFor').value) ? S.user.name + ' on behalf of ' + $('bkFor').value : S.user.name; let n = 0;
    try {
      for (const id of ids) { const d = S.defects.find(x => x.id === id); if (!d) continue; $('bkSt').textContent = `Updating ${++n} of ${ids.length}…`; const t = new Date().toISOString(), patch = { updated: t, updatedBy: S.user.email }; let txt = '';
        if (kind === 'close') { patch.status = 'Closed'; txt = 'Accepted and closed' + (c ? ': ' + c : '.'); }
        if (kind === 'reopen') { patch.status = 'Open'; txt = 'Reopened and sent back: ' + c; }
        if (kind === 'status') { patch.status = v; txt = 'Status set to ' + v + (c ? ': ' + c : '.'); }
        if (kind === 'resp') { patch.responsible = v; txt = 'Responsible set to ' + v + (c ? ': ' + c : '.'); }
        await S.store.updateDefect(S.project.id, id, patch, [{ t, who, txt }]); }
      closeModal(); toast(ids.length + ' items updated'); S.bulk = new Set(); bulkBar();
    } catch (e) { $('bkSt').textContent = ''; toast('Stopped: ' + e.message, 6000); $('bkGo').disabled = false; }
  };
}
/* ---- test mode: sandbox copy of the project in a local store, viewed as a chosen role ---- */
async function enterTestMode(role) {
  const pid = S.project.id, bz = busy('Making a test copy of the project…');
  try {
    if (!S.testMode) S.realStore = S.store;
    const sb = await createSandbox(S.realStore, pid, role, st => bz.set('Copying ' + st + '…'));
    cleanupProject(); S.store = sb; S.testMode = true; S.viewAs = role; S.sup = false;
    const realUser = S.user; S.realUser = S.realUser || realUser; S.user = sb.user;
    await openProject(pid, true); viewAsBar(); bz.done(); toast('Test mode: viewing as ' + (ROLES[role] || role) + '. Nothing here is saved.', 5000);
  } catch (e) { bz.done(); console.error(e); toast('Could not start test mode: ' + e.message, 6000); }
}
async function leaveTestMode() {
  if (!S.testMode) return; const pid = S.project.id, bz = busy('Leaving test mode…');
  try { const sb = S.store; cleanupProject(); S.store = S.realStore; S.user = S.realUser; S.testMode = false; S.viewAs = null; S.sup = await S.store.isSuper(); try { await sb.wipe(); } catch (e) {} await openProject(pid, true); viewAsBar(); bz.done(); toast('Back to the live project. The test copy has been discarded.'); }
  catch (e) { bz.done(); toast('Could not leave test mode cleanly: ' + e.message + '. Reload the app.', 8000); }
}
function viewAsBar() { Try.chip(); let b = $('viewAsBar'); if (!b) { b = document.createElement('div'); b.id = 'viewAsBar'; document.body.appendChild(b); } document.body.classList.toggle('testmode', !!S.testMode); if (S.testMode) { b.innerHTML = `🧪 <b>PRACTICE</b> · <b>${esc(ROLES[S.viewAs] || S.viewAs)}</b> · ${isMobile() ? 'not saved' : 'nothing you do here is saved'} · ${Try.active() ? `<a href="#" id="vaTry">Steps ${Try.count()}</a> · ` : ''}<a href="#" id="vaStop">Leave</a>`; b.classList.add('show'); if ($('vaTry')) $('vaTry').onclick = e => { e.preventDefault(); Try.openSteps(); }; requestAnimationFrame(() => document.body.style.setProperty('--tb', (b.offsetHeight + 4) + 'px')); $('vaStop').onclick = e => { e.preventDefault(); leaveTestMode(); }; } else b.classList.remove('show'); }
// A password sign-in has not confirmed its email, so invitations cannot be matched yet. Send the confirmation email at once
// (no more than every 10 minutes), say so plainly, and keep checking: the moment the link is clicked the projects open.
let verifyTimer = null;
async function autoVerify() {
  const box = document.querySelector('#plist .empty'); if (!box) return; const em = S.user.email, k = 'rd-verify-' + S.user.uid;
  box.innerHTML = `<b>One more step: confirm your email address</b><br><br>We have sent a confirmation email to <b>${esc(em)}</b>.<br>Open it and click the link. This page will open your projects by itself as soon as you have.<br><br><span class="small">Not there? Check your junk or spam folder.</span><br><br><button id="pVerAgain">Send the email again</button><p class="note" id="pVerMsg"></p>`;
  const send = async force => { let last = 0; try { last = +localStorage.getItem(k) || 0; } catch (e) {} if (!force && Date.now() - last < 600000) return; try { await S.store.sendVerify(); try { localStorage.setItem(k, Date.now()); } catch (e) {} if (force) $('pVerMsg').textContent = 'Sent again to ' + em + '.'; } catch (e) { const m = $('pVerMsg'); if (m) m.textContent = /too-many/.test(e.code || '') ? 'An email was sent a moment ago. Please check your inbox and junk folder.' : 'Could not send the email: ' + friendly(e); } };
  $('pVerAgain').onclick = () => send(true); send(false);
  clearInterval(verifyTimer);
  const check = async () => { if (!S.user) return clearInterval(verifyTimer); if (!(await S.store.reloadUser())) return; clearInterval(verifyTimer); window.removeEventListener('focus', check); const m = $('pVerMsg'); if (m) m.textContent = 'Email confirmed. Opening your projects…'; try { const r = await S.store.claimReport(); if (r.n) toast('You have been added to ' + r.n + ' project' + (r.n > 1 ? 's' : '')); else if (m) { m.textContent = r.msg || ''; } } catch (e) {} showProjects(); };
  verifyTimer = setInterval(check, 4000); window.addEventListener('focus', check);
}
export function friendly(e) { const c = (e && e.code) || ''; if (/popup-closed/.test(c)) return 'Sign-in window was closed.'; if (/unauthorized-domain/.test(c)) return 'This web address is not authorised in Firebase (Authentication > Settings > Authorised domains).'; if (/operation-not-allowed/.test(c)) return 'This sign-in method is not turned on in Firebase yet.'; if (/invalid-action-code|expired/.test(c)) return 'That sign-in link has expired or been used. Ask for a new one.'; if (/wrong-password|invalid-credential|invalid-login/.test(c)) return 'Wrong email or password. If you have not set a password yet, tap "Create a password".'; if (/user-not-found/.test(c)) return 'No password set for this email yet. Tap "Create a password".'; if (/weak-password/.test(c)) return 'Choose a stronger password (at least 8 characters).'; if (/too-many-requests/.test(c)) return 'Too many attempts. Wait a few minutes or use "Forgot password".'; if (/network-request-failed/.test(c)) return 'No connection. Sign-in needs data the first time; once signed in the app works offline.'; return (e && e.message) || String(e); }
export async function netbar() { const n = await outboxCount(); const b = $('netbar'); b.textContent = !navigator.onLine ? 'No coverage: everything you save stays on this phone and syncs when you are back in service' + (S.defects.filter(d => d.aiPending).length ? ` (${S.defects.filter(d => d.aiPending).length} site note${S.defects.filter(d => d.aiPending).length > 1 ? 's' : ''} waiting for the AI)` : '') + (n ? ` (${n} photo${n > 1 ? 's' : ''} waiting)` : '') : (n ? `Uploading ${n} photo${n > 1 ? 's' : ''}…` : ''); b.classList.toggle('show', !navigator.onLine || n > 0); }

/* ================================================================ projects */
export async function showProjects() {
  if (HOOK.projects) return HOOK.projects();
  cleanupProject(); delete S.local.lastProject; saveLocal(); show('scrProjects');
  $('pUser').textContent = S.user.email + (S.sup ? ' · System admin' : '') + (isDemo() ? ' · DEMO' : '');
  $('plist').innerHTML = '<div class="empty">Loading projects…</div>';
  let list = [];
  try { list = await S.store.listProjects(); } catch (e) { if (/permission/i.test(e.message || '') && S.store.verified === false) list = []; else { $('plist').innerHTML = `<div class="empty">Could not load projects: ${esc(friendly(e))}<br><br>${/permission/i.test(e.message) ? `<b>${esc(S.user.email)}</b> is not a member of any project yet. Ask the project admin to invite this exact email address (menu > Users and access), then sign in again. If you have another account that already has access, sign out and use that one.` : ''}</div>`; return; } }
  list.sort((a, b) => natural(a.name, b.name)); maybeNag();
  const cards = await Promise.all(list.map(async p => `<div class="pcard" data-id="${esc(p.id)}"><div class="cl">${p.clientLogo ? `<img src="${esc(await imgUrl(p.clientLogo))}" alt="">` : ''}<span>${esc(p.client || '')}</span></div><h3>${esc(p.name)}</h3><div class="muted small">${esc(p.address || '')}</div><div><span class="role">${esc(ROLES[(p.members || {})[S.user.uid]] || (S.sup ? 'System admin' : ''))}</span>${p.archived ? ' <span class="tag">Archived</span>' : ''}</div></div>`));
  $('plist').innerHTML = cards.join('') + (S.sup ? '<div class="pcard new" id="pNew">+ New project</div><div class="pcard new" id="pPack" style="border-color:var(--teal)">⬇ Set up from a project pack<small style="font-weight:400;color:var(--muted)">or restore from a handover pack\'s data file. You can also drag the .json file onto this page</small></div><input type="file" id="fPack" accept=".json" hidden>' : '') + (!list.length && !S.sup ? `<div class="empty">You have not been added to any projects yet.<br>Ask the project administrator to invite <b>${esc(S.user.email)}</b>.<br><br><span class="small">Your user ID: <span class="codebox">${esc(S.user.uid)}</span></span><br><br><button class="go" id="pRetry">Check for my invitation again</button><p class="note" id="pRetryMsg"></p></div>` : '');
  if ($('pRetry') && S.store.sendVerify && S.store.verified === false) autoVerify();
  if ($('pRetry')) $('pRetry').onclick = async () => { $('pRetry').disabled = true; $('pRetryMsg').textContent = 'Checking…'; let r; try { if (S.store.reloadUser) await S.store.reloadUser(); r = await S.store.claimReport(); } catch (e) { r = { msg: friendly(e) }; } if (r.n) { toast('You have been added to ' + r.n + ' project' + (r.n > 1 ? 's' : '')); return showProjects(); } $('pRetryMsg').innerHTML = esc(r.msg || 'Nothing found.') + (S.store.sendVerify && /not confirmed the email/.test(r.msg || '') ? '<br><br><button class="go" id="pVer">Email me a confirmation link</button><br><span class="small">Open the email, tap the link, then come back here and press "Check for my invitation again".</span>' : ''); $('pRetry').disabled = false;
    if ($('pVer')) $('pVer').onclick = async () => { $('pVer').disabled = true; try { await S.store.sendVerify(); $('pRetryMsg').textContent = 'Confirmation email sent to ' + S.user.email + '. Check your inbox (and junk folder), tap the link, then press "Check for my invitation again".'; } catch (e) { $('pRetryMsg').textContent = 'Could not send the email: ' + friendly(e); $('pVer').disabled = false; } }; };
  $('plist').querySelectorAll('.pcard[data-id]').forEach(c => c.onclick = () => openProject(c.dataset.id));
  if ($('pNew')) $('pNew').onclick = () => Setup.newProjectWizard();
  if ($('pPack')) { $('pPack').onclick = () => $('fPack').click(); $('fPack').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) Admin.importJson(f); }; }
}

function cleanupProject() { FM.stop(); if (S.unsub) { S.unsub(); S.unsub = null; } S.project = null; S.defects = []; S.plans = []; S.sel = null; }
export async function openProject(pid, quiet) {
  const b = quiet ? null : busy('Opening project…');
  try {
    const p = await S.store.getProject(pid);
    if (!p) { b && b.done(); if (!quiet) toast('Project not found or no access'); return false; }
    cleanupProject();
    S.project = withDefaults(p); S.role = (p.members || {})[S.user.uid] || (S.sup ? 'admin' : '');
    if (!S.role) { b && b.done(); return false; }
    S.local.lastProject = pid; saveLocal();
    ActiveTime.start(pid);
    S.prevSeen = ((p.memberInfo || {})[S.user.uid] || {}).lastSeen || ''; S.actHidden = false;
    try { const ls = ((p.memberInfo || {})[S.user.uid] || {}).lastSeen; if (S.store.touch && navigator.onLine && (!ls || Date.now() - Date.parse(ls) > 30 * 60000)) S.store.touch(pid); } catch (e) {}
    S.plans = await S.store.listPlans(pid);
    S.ai = can.raise() ? await S.store.getPrivate(pid) : {}; S.aiAdmin = can.realAdmin() ? await S.store.getPrivate(pid, 'admin') : {};
    S.curPlan = S.plans[0] ? S.plans[0].id : null;
    show('scrWork'); applyProjectChrome(); initFilters(); renderPlanTabs();
    await showPlan(S.curPlan);
    try { Sync.autoStart(); } catch (e) {}
    setTimeout(() => keepPlansOnPhone(false), 4000);
    applyDeepLink(); Try.chip();
    const sc = myScope(); if (sc) S.project.sources = sc.slice();
    S.unsub = S.store.watchDefects(pid, list => { S.defects = list; filtersDirty = true; render(); flushOutbox().then(netbar).then(processPendingAI); }, e => toast('Sync problem: ' + friendly(e), 5000), sc);
    if (HOOK.project) HOOK.project(S.project);
    FM.start(pid); setTab('list'); b && b.done(); return true;
  } catch (e) { b && b.done(); console.error(e); if (!quiet) toast('Could not open the project: ' + friendly(e), 5000); return false; }
}
// A link that opens one item: the project and the item, so it works for someone whose last project was a different one.
export const itemLink = d => HOME + '#p=' + encodeURIComponent(S.project.id) + '&id=' + encodeURIComponent(d.id);
// The link is kept through sign-in (Google sign-in can come back without it)
const LINK0 = (() => { try { const h = String(location.hash || ''); if (/(^|[#&])(id|sub|unit|p|site)=/.test(h)) sessionStorage.setItem('rd-link', h); return h || sessionStorage.getItem('rd-link') || ''; } catch (e) { return location.hash || ''; } })();
const linkProject = () => { try { return new URLSearchParams(String(LINK0).replace(/^#/, '')).get('p') || ''; } catch (e) { return ''; } };
// Links from the summary email: #sub=TGW shows that subcontractor's open items, #unit=27 that unit's, #id=MC-012 opens the item.
// a shared link opened while the app is already open in this tab only changes the part after #, so act on it then too
addEventListener('hashchange', async () => { const h = new URLSearchParams(String(location.hash || '').replace(/^#/, '')); if (!h.get('site') && !h.get('id') && !h.get('sub') && !h.get('unit')) return;
  const p = h.get('p'); if (p && (!S.project || S.project.id !== p)) { try { sessionStorage.setItem('rd-link', location.hash); } catch (e) {} await openProject(p, true); } else applyDeepLink(); });
function applyDeepLink() {
  const h = new URLSearchParams(String(location.hash || LINK0 || '').replace(/^#/, '')); try { sessionStorage.removeItem('rd-link'); } catch (e) {} if (![...h.keys()].length) return;
  const sub = h.get('sub'), unit = h.get('unit'), id = h.get('id'); try { history.replaceState(null, '', location.pathname + location.search); } catch (e) {}
  if (h.get('site')) { const sid = h.get('site'); let k = 0;   // the project's sections and sites load in the background: keep trying for about 15 seconds
    const go = () => { k++; if (FM.currentModule() !== 'sites') FM.setModule('sites');
      if (FM.currentModule() === 'sites' && SF.hasSite(sid)) return SF.focusSite(sid);
      if (k < 20) return setTimeout(go, 750);
      toast(FM.currentModule() === 'sites' ? 'That site could not be found. It may have been removed.' : 'That link is to the Site finder, which this project or your access does not include.', 8000); };
    setTimeout(go, 600); return; }
  if (h.has('tryit')) { setTimeout(() => { if (S.project && !S.testMode) Try.start(); }, 1500); return; }
  if (h.get('p') && S.project && h.get('p') !== S.project.id) return;
  if (HOOK.link) return HOOK.link({ id, sub, unit });
  const go = (k = 0) => { if (id) { const d = S.defects.find(q => q.id === id); if (d) { setTab('list'); openEditor(d); } else if (k < 8) setTimeout(() => go(k + 1), 1500); else toast(`${id} could not be found. It may have been deleted, or you may not have access to it.`, 8000); return; }
    Object.assign(S.F, { q: '', block: '', level: '', unit: '', sev: '', trade: '', resp: '', sub: '', review: false, toReview: false, overdue: false, back: false, fresh: false, mine: false }); S.F.status = new Set(['Open', 'In progress', 'Ready for review', 'Disputed']);
    if (sub) { const m = [...new Set(S.defects.map(d => d.subcontractor).filter(Boolean))].find(n => n.toLowerCase() === sub.toLowerCase()); if (m) S.F.sub = m; else S.F.q = sub; }
    if (unit) S.F.unit = unit; filtersDirty = true; if (S.F.q) $('q').value = S.F.q; setTab('list'); render(); toast(sub ? 'Showing open items for ' + sub : 'Showing open items for Unit ' + unit, 5000); };
  setTimeout(go, 2500);   // after the defects have loaded
}
export async function reloadProject() { const p = await S.store.getProject(S.project.id); S.project = withDefaults(p); S.plans = await S.store.listPlans(p.id); if (!S.plans.find(x => x.id === S.curPlan)) S.curPlan = S.plans[0] ? S.plans[0].id : null; applyProjectChrome(); initFilters(); renderPlanTabs(); await showPlan(S.curPlan); render(); }
export function applyProjectChrome() {
  const p = S.project; $('wTitle').firstChild.textContent = p.name; $('wSub').textContent = [p.address, p.client, ROLES[S.role] + (S.sup && S.role !== 'admin' ? ' (system admin)' : '')].filter(Boolean).join(' · ');
  $('bNew').style.display = can.raise() ? '' : 'none'; $('fab').style.display = can.raise() ? '' : 'none';
}

/* ================================================================ filters & list */
const MS = '||', mv = v => v ? String(v).split(MS) : [], mHas = (v, x) => !v || mv(v).includes(x), mTxt = v => mv(v).map(x => x === '-' ? 'common areas' : x).join(' or ');
function fillSel(id, first, arr, v) { const many = mv(v).length > 1; $(id).innerHTML = `<option value="">${first}</option>` + arr.map(a => `<option ${!many && a === v ? 'selected' : ''} value="${esc(a)}">${esc(a)}</option>`).join('') + (many ? `<option selected value="${esc(v)}" data-sum="1">${esc(mv(v).length + ' selected: ' + mTxt(v))}</option>` : ''); }
// Every filter dropdown opens as a tick list, so several values can be chosen at once
function multiPick(sel, key) {
  sel.addEventListener('mousedown', e => { e.preventDefault(); open(); }); sel.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } });
  sel.addEventListener('touchend', e => { e.preventDefault(); open(); });
  function open() {
    document.querySelectorAll('.mpop').forEach(x => x.remove());
    const opts = [...sel.options].filter(o => o.value && !o.dataset.sum), cur = new Set(mv(S.F[key])), r = sel.getBoundingClientRect();
    const pop = document.createElement('div'); pop.className = 'mpop'; pop.style.left = Math.max(4, Math.min(r.left, innerWidth - 284)) + 'px'; pop.style.top = Math.min(r.bottom + 4, innerHeight - 340) + 'px';
    pop.innerHTML = `<div class="mh"><b>${esc(sel.options[0].text)}</b><button data-x="all">All</button><button data-x="none">None</button></div><div class="ml">${opts.map(o => `<label><input type="checkbox" value="${esc(o.value)}" ${cur.has(o.value) ? 'checked' : ''}> ${esc(o.text)}</label>`).join('')}</div><div class="mf"><button data-x="clr">Show all</button><button class="go" data-x="ok">Apply</button></div>`;
    document.body.appendChild(pop);
    const boxes = [...pop.querySelectorAll('input')], done = v => { pop.remove(); document.removeEventListener('pointerdown', away, true); S.F[key] = v; filtersDirty = true; render(); };
    const away = e => { if (!pop.contains(e.target)) { pop.remove(); document.removeEventListener('pointerdown', away, true); } };
    setTimeout(() => document.addEventListener('pointerdown', away, true), 0);
    pop.onclick = e => { const x = e.target.dataset.x; if (!x) return; if (x === 'all' || x === 'none') boxes.forEach(b => b.checked = x === 'all'); if (x === 'clr') done(''); if (x === 'ok') { const v = boxes.filter(b => b.checked).map(b => b.value); done(v.length === boxes.length ? '' : v.join(MS)); } };
  }
}
function initFilters() {
  const p = S.project, F = S.F, D = S.defects;
  const blocks = [...new Set([...S.plans.map(x => x.block), ...D.map(d => d.block)].filter(Boolean))].sort(natural);
  const levels = [...new Set([...S.plans.map(x => x.level), ...D.map(d => d.level)].filter(Boolean))];
  const units = [...new Set([...unitList(p), ...D.map(d => d.unit).filter(Boolean).map(String)])].sort(natural);
  fillSel('fBlock', 'All blocks', blocks, F.block); fillSel('fLevel', 'All levels', levels, F.level);
  fillSel('fUnit', 'All units', ['-', ...units], F.unit); $('fUnit').querySelector('option[value="-"]').textContent = 'Common / no unit';
  setProjectCtx(p); const sl = sevLabel(p); fillSel('fSev', sl === 'Severity' ? 'All severities' : 'All ' + sl.toLowerCase().replace(/y$/, 'ie') + 's', p.severities, F.sev); const so = document.querySelector('#sort option[value=sev]'); if (so) so.textContent = 'Sort: ' + sl.toLowerCase(); fillSel('fTrade', 'All trades', p.trades, F.trade);
  { const by = [...new Set(D.map(d => d.source).filter(Boolean))].sort(); fillSel('fBy', 'All raised by (company)', by, F.by); $('fBy').style.display = by.length > 1 ? '' : 'none'; } { const subs = subList(); fillSel('fSub', 'All subcontractors', subs, F.sub); $('fSub').style.display = subs.length ? '' : 'none'; } fillSel('fResp', 'All responsible', [...new Set([...p.responsible, ...D.map(d => d.responsible).filter(Boolean)])], F.resp);
}
let filtersDirty = true;
// Items waiting for this person to inspect: ones they raised, ones in their company's registers (by register limit, or a register
// named after their company, e.g. "Maynard Marks" for maynardmarks.co.nz), or everything for admins. Imported items have no creator,
// so going by the creator alone hid a consultant's whole queue.
const FREE_MAIL = /^(gmail|googlemail|hotmail|outlook|live|yahoo|icloud|xtra|me)$/;
const squash = s => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
export function ownsRegister(src) { const sc = myScope(); if (sc && sc.includes(src)) return true; const dom = domainOf(S.user && S.user.email).split('.')[0]; return dom.length >= 4 && !FREE_MAIL.test(dom) && squash(src).includes(dom); }
// Items whose latest movement sent them back to the contractor, and items raised since this person last opened the project
const lastMove = d => (d.history || []).filter(h => (h.st && h.st[1]) || WF_TO.some(x => x[0].test(String(h.txt || '')))).sort((a, b) => String(b.t || '').localeCompare(String(a.t || '')))[0];
export const sentBack = d => d.status === 'Open' && /^Reopened/i.test(String((lastMove(d) || {}).txt || ''));
export const isNew = d => !!S.prevSeen && String(d.created || '') > S.prevSeen && d.createdBy !== S.user.email;
// "Your actions": what this person should do next, at the top of the list each time they open the project
function myActions() {
  const D = S.defects, A = [], ins = D.filter(mineToInspect).length, od = D.filter(overdue).length, back = D.filter(sentBack).length, fresh = D.filter(isNew).length, disp = D.filter(d => d.status === 'Disputed').length;
  if (can.contractor()) { if (back) A.push(['↩', back, 'sent back to you', { back: true }]); if (od) A.push(['⏰', od, 'past their due date', { overdue: true }]); if (fresh) A.push(['🆕', fresh, 'new since your last visit', { fresh: true }]); }
  else if (can.client()) { const mine = D.filter(d => d.createdBy === S.user.email), mOd = mine.filter(overdue).length, mOpen = mine.filter(d => d.status !== 'Closed').length;
    if (ins) A.push(['🔎', ins, 'ready for you to check', { toReview: true }]); if (mOd) A.push(['⏰', mOd, 'of your items past their due date', { overdue: true, mine: true }]);
    if (mOpen) A.push(['📝', mOpen, 'of your items still open', { mine: true }]); if (fresh) A.push(['🆕', fresh, 'new since your last visit', { fresh: true }]); }
  else { if (ins) A.push(['🔎', ins, 'waiting for you to inspect', { toReview: true }]); if (disp && can.edit()) A.push(['⚑', disp, 'disputed by the contractor', { status: new Set(['Disputed']) }]); if (od) A.push(['⏰', od, 'overdue with the contractor', { overdue: true }]); if (fresh) A.push(['🆕', fresh, 'new since your last visit', { fresh: true }]); }
  const subs = S.fm && Sub.counts ? Sub.counts() : null; if (subs && can.edit() && subs.review) A.push(['📄', subs.review, 'warranty submissions to review', 'subs']); if (subs && can.contractor() && subs.fix) A.push(['📄', subs.fix, 'warranty submissions to fix', 'subs']);
  return A;
}
function renderActions() {
  let el = $('myAct'); if (!el) { el = document.createElement('div'); el.id = 'myAct'; $('list').parentNode.insertBefore(el, $('list')); }
  const A = S.actHidden ? [] : myActions(); el.hidden = !A.length; if (!A.length) { el.innerHTML = ''; return; }
  el.innerHTML = `<div class="myact"><b>Your actions</b>${S.prevSeen ? `<span class="muted small"> · last visit ${esc(nzDT(S.prevSeen))}</span>` : ''}<button class="x" id="maX" title="Hide until next time">✕</button><div class="mabtns">${A.map((a, i) => `<button data-ma="${i}"><span>${a[0]}</span><b>${a[1]}</b> ${esc(a[2])}</button>`).join('')}</div></div>`;
  $('maX').onclick = () => { S.actHidden = true; renderActions(); };
  el.querySelectorAll('[data-ma]').forEach(b => b.onclick = () => { const f = A[+b.dataset.ma][3]; if (f === 'subs') { FM.showSubs(); return; }
    Object.assign(S.F, { q: '', block: '', level: '', unit: '', sev: '', trade: '', resp: '', sub: '', by: '', review: false, toReview: false, overdue: false, back: false, fresh: false, mine: false }, f); if (!f.status) S.F.status = new Set(['Open', 'In progress', 'Ready for review', 'Disputed']); $('q').value = ''; filtersDirty = true; setTab('list'); render(); });
}
export const overdue = d => !!d.targetDate && !['Closed', 'Ready for review'].includes(d.status) && d.targetDate < todayISO();
export const mineToInspect = d => d.status === 'Ready for review' && !can.contractor() && (can.admin() || d.createdBy === S.user.email || ownsRegister(d.source));
export function filtered() {
  const F = S.F, q = F.q.trim().toLowerCase();
  const r = HOOK.only ? S.defects.filter(d => HOOK.only.has(d.id)) : S.defects.filter(d => (F.toReview ? mineToInspect(d) : F.overdue ? overdue(d) : F.back ? sentBack(d) : F.fresh ? isNew(d) : F.review ? (d.aiReview || d.aiPending) : F.status.has(d.status)) && mHas(F.block, d.block) && mHas(F.level, d.level) && (!F.unit || mv(F.unit).some(u => u === '-' ? !d.unit : String(d.unit) === u)) && mHas(F.sev, d.severity) && mHas(F.trade, d.trade) && mHas(F.resp, d.responsible) && mHas(F.sub, d.subcontractor) && mHas(F.by, d.source || '') && (!F.mine || d.createdBy === S.user.email) && (!q || Search.hit(q, d, [d.id, d.title, d.desc, d.element, d.room, 'unit ' + d.unit, d.trade, d.action, d.extRef, d.responsible, d.subcontractor, d.item, d.status].join(' '))));
  const ns = (a, b) => natural(a.id, b.id), pre = S.project.idPrefix + '-';
  if (F.sort === 'upd') r.sort((a, b) => (b.updated || '').localeCompare(a.updated || ''));
  else if (F.sort === 'loc') r.sort((a, b) => natural(a.block || 'z', b.block || 'z') || (a.level || '').localeCompare(b.level || '') || natural(a.unit || 'zzz', b.unit || 'zzz') || ns(a, b));
  else if (F.sort === 'sev') r.sort((a, b) => S.project.severities.indexOf(a.severity) - S.project.severities.indexOf(b.severity) || ns(a, b));
  else r.sort((a, b) => (a.id.startsWith(pre) === b.id.startsWith(pre)) ? ns(a, b) : (a.id.startsWith(pre) ? -1 : 1));
  return r;
}
export async function render() {
  if (!S.project) return;
  if (filtersDirty) { initFilters(); filtersDirty = false; }
  if (HOOK.render) return HOOK.render();
  const D = S.defects, c = {}; S.project.statuses.forEach(s => c[s] = 0); D.forEach(d => c[d.status] = (c[d.status] || 0) + 1);
  const maj = D.filter(d => d.status !== 'Closed' && isMajor(d)).length, codes = S.project.severities.map(sevCode), coded = codes.every(Boolean), byCat = coded ? S.project.severities.map((s, i) => [codes[i], D.filter(d => d.status !== 'Closed' && d.severity === s).length, s]) : null, tri = D.filter(d => d.status !== 'Closed' && d.severity === 'To triage').length;
  const pend = D.filter(d => d.aiPending).length, rev = D.filter(d => d.aiReview).length, toRev = D.filter(mineToInspect).length;
  $('counts').innerHTML = S.project.statuses.map(s => `<button class="cnt ${S.F.status.has(s) ? 'on' : ''}" data-s="${s}"><i style="background:${SCOL[s]}"></i>${s} <b>${c[s]}</b></button>`).join('') + `<span class="cnt cats" title="Open items by ${esc(sevLabel(S.project).toLowerCase())}. Tap a letter to show only those."><em>${esc(sevLabel(S.project))}</em>${byCat ? byCat.map(c => `<button class="catb ${S.F.sev === c[2] ? 'on' : ''}" data-sev="${esc(c[2])}" title="${esc(c[2])}">${esc(c[0])} <b>${c[1]}</b></button>`).join('') : `Major <b>${maj}</b>`}${tri ? ` · To triage <b>${tri}</b>` : ''}</span>` + (rev || pend || S.F.review ? `<button class="cnt chk ${S.F.review ? 'on' : ''}" data-r="1">✨ To check <b>${rev}</b>${pend ? ` · 📵 Waiting for coverage <b>${pend}</b>` : ''}</button>` : '') + (toRev || S.F.toReview ? `<button class="cnt chk ${S.F.toReview ? 'on' : ''}" data-tr="1">🔎 For me to inspect <b>${toRev}</b></button>` : '') + (D.some(overdue) || S.F.overdue ? `<button class="cnt chk over ${S.F.overdue ? 'on' : ''}" data-ov="1" title="Past their due date and still with the contractor">⏰ Overdue <b>${D.filter(overdue).length}</b></button>` : '');
  $('counts').querySelectorAll('button').forEach(b => b.onclick = () => { if (b.dataset.sev) { S.F.sev = S.F.sev === b.dataset.sev ? '' : b.dataset.sev; render(); return; } if (b.dataset.r) { S.F.review = !S.F.review; render(); return; } if (b.dataset.tr) { S.F.toReview = !S.F.toReview; render(); return; } if (b.dataset.ov) { S.F.overdue = !S.F.overdue; render(); return; } const s = b.dataset.s; S.F.status.has(s) ? S.F.status.delete(s) : S.F.status.add(s); render(); });
  const L = filtered();
  $('lmeta').textContent = L.length + ' of ' + D.length + ' shown'; filterChips(); try { renderActions(); } catch (e) { console.warn('actions', e); }
  $('list').innerHTML = L.length ? L.map(d => { const sev = isMajor(d) ? 'sev-maj' : d.severity === 'To triage' ? 'sev-tri' : ''; const ph = (d.photos || [])[0];
    return `<div class="card ${S.sel === d.id ? 'sel' : ''} ${S.bulk && S.bulk.has(d.id) ? 'picked' : ''}" style="--c:${SCOL[d.status] || '#999'}" data-id="${esc(d.id)}">${S.bulk ? `<label class="pick"><input type="checkbox" data-pick="${esc(d.id)}" ${S.bulk.has(d.id) ? 'checked' : ''}></label>` : ''}<div class="thc"${ph || d.plan ? '' : ' hidden'}>${ph ? `<div class="thw"><img class="th" data-ph="${esc(d.id)}" alt="" draggable="false"><button class="phn" data-gal="${esc(d.id)}" title="Open the photos">📷 ${d.photos.length}</button></div>` : ''}${d.plan && d.x != null ? `<img class="snip" data-sn="${esc(d.id)}" alt="Location on the plan" title="Tap to see where it is. Press and hold for a quick look." draggable="false">` : ''}</div><div class="b"><div class="t">${esc(d.id)} · ${esc(d.title || d.element || '(untitled)')}</div><div class="d">${esc(d.desc)}</div><div class="m"><span class="pill" style="background:${SCOL[d.status] || '#999'}">${esc(d.status)}</span>${overdue(d) ? `<span class="tag over" title="Due ${esc(nzDate(d.targetDate))}">Overdue</span>` : d.targetDate && !['Closed', 'Ready for review'].includes(d.status) ? `<span class="tag">Due ${esc(nzDate(d.targetDate))}</span>` : ''}${d.severity ? `<span class="tag ${sev}">${esc(d.severity)}</span>` : ''}${locText(d) ? `<span class="tag">${esc(locText(d))}</span>` : ''}${d.trade ? `<span class="tag">${esc(d.trade)}</span>` : ''}${d.subcontractor ? `<span class="tag">${esc(d.subcontractor)}</span>` : ''}${d.aiPending ? '<span class="tag chk">📵 Waiting for coverage</span>' : ''}${d.aiReview ? '<span class="tag chk">✨ To check</span>' : ''}${d.general && !d.plan ? '<span class="tag">General</span>' : ''}</div></div></div>`; }).join('') : `<div class="empty">${D.length ? 'No defects match these filters.' : 'No defects yet.' + (can.edit() ? ' Tap the microphone or + New to raise one, or import a register from the ☰ menu.' : '')}</div>`;
  $('list').querySelectorAll('[data-gal]').forEach(t => t.onclick = e => { e.stopPropagation(); const d = S.defects.find(x => x.id === t.dataset.gal); if (d) gallery(d.photos, 0, d.id + ' · ' + (d.title || '')); });
  snipWatch($('list'));
  $('list').querySelectorAll('.loc[data-loc]').forEach(t => t.onclick = e => { e.stopPropagation(); const d = S.defects.find(x => x.id === t.dataset.loc); if (d) showLocation(d); });
  $('list').querySelectorAll('[data-pick]').forEach(cb => { cb.onclick = e => e.stopPropagation(); cb.onchange = () => { cb.checked ? S.bulk.add(cb.dataset.pick) : S.bulk.delete(cb.dataset.pick); cb.closest('.card').classList.toggle('picked', cb.checked); bulkBar(); }; });
  $('list').querySelectorAll('.card').forEach(el => el.onclick = () => { if (S.bulk) { const cb = el.querySelector('[data-pick]'); if (cb) { cb.checked = !cb.checked; cb.onchange(); } return; } const d = S.defects.find(x => x.id === el.dataset.id); S.sel = d.id; if (d.plan && !isMobile()) showPlan(d.plan, d); render(); openEditor(d); });
  // thumbnails load lazily
  $('list').querySelectorAll('img[data-ph]').forEach(async im => { const d = S.defects.find(x => x.id === im.dataset.ph); if (d && d.photos[0]) im.src = await photoSrc(d.photos[0]); peekable(im); });
  renderPins();
}
// Filters fold away under the search box; anything that is narrowing the list shows as a chip that can be tapped off.
const F_NAMES = { block: 'Block', level: 'Level', unit: 'Unit', sev: null, trade: 'Trade', resp: 'Responsible', sub: 'Subcontractor', by: 'Raised by' };
function filterChips() {
  const F = S.F, on = Object.keys(F_NAMES).filter(k => F[k]).map(k => [k, (F_NAMES[k] ? F_NAMES[k] + ' ' : '') + mTxt(F[k])]);
  if (F.q) on.unshift(['q', 'Search "' + F.q + '"']); if (F.review) on.push(['review', 'To check']); if (F.toReview) on.push(['toReview', 'For me to inspect']); if (F.overdue) on.push(['overdue', 'Overdue']); if (F.back) on.push(['back', 'Sent back to you']); if (F.fresh) on.push(['fresh', 'New since your last visit']); if (F.mine) on.push(['mine', 'Raised by me']);
  const n = on.filter(o => o[0] !== 'q').length, tg = $('fTog'), open = S.fOpen == null ? !isMobile() : S.fOpen;
  $('fMore').classList.toggle('open', open); tg.classList.toggle('on', open); tg.classList.toggle('has', n > 0); tg.innerHTML = (open ? '▴' : '▾') + ' Filters' + (n ? ` <b>${n}</b>` : '');
  $('fChips').innerHTML = on.length ? `<span class="fcl">Showing only:</span>` + on.map(o => `<button data-fx="${o[0]}">${esc(o[1])} ✕</button>`).join('') + (on.length > 1 ? '<button class="all" data-fx="*">Clear all</button>' : '') : '';
  $('fChips').querySelectorAll('button').forEach(b => b.onclick = () => { const k = b.dataset.fx; if (k === '*') { $('clr').click(); return; } S.F[k] = ['review', 'toReview', 'overdue', 'back', 'fresh', 'mine'].includes(k) ? false : ''; if (k === 'q') $('q').value = ''; filtersDirty = true; render(); });
}
// A square cut-out of the plan centred on an item's pin. Plan images are decoded once and cut-outs are remembered.
const planImgs = new Map(), snips = new Map();
export const planImg = p => planImage(p);
const planImage = p => { if (!planImgs.has(p.img)) planImgs.set(p.img, (async () => loadImage(await imgUrl(p.img)))().catch(e => { planImgs.delete(p.img); throw e; })); return planImgs.get(p.img); };
export async function snip(d, px, span) {
  const p = S.plans.find(q => q.id === d.plan); if (!p || d.x == null) return '';
  const key = [p.img, d.x, d.y, d.status, px, span].join('|'); if (snips.has(key)) return snips.get(key);
  const im = await planImage(p), c = document.createElement('canvas'), x = c.getContext('2d'); c.width = c.height = px;
  const sc = px / (p.w / (span || 3.2)), cx = d.x * p.w * sc, cy = d.y * p.h * sc;
  x.fillStyle = '#fff'; x.fillRect(0, 0, px, px); x.drawImage(im, px / 2 - cx, px / 2 - cy, p.w * sc, p.h * sc);
  const col = SCOL[d.status] || '#d64545', big = px > 300, rr = big ? Math.max(8, px * 0.011) : Math.max(5, px * 0.075);
  if (big) { x.strokeStyle = col; x.globalAlpha = 0.55; x.lineWidth = 3; x.beginPath(); x.arc(px / 2, px / 2, rr * 4.2, 0, 7); x.stroke(); x.globalAlpha = 1; }
  x.fillStyle = col; x.beginPath(); x.arc(px / 2, px / 2, rr, 0, 7); x.fill(); x.strokeStyle = '#fff'; x.lineWidth = big ? 2.5 : Math.max(2, px * 0.02); x.stroke();
  const u = c.toDataURL('image/jpeg', 0.82); if (snips.size > 1500) snips.clear(); snips.set(key, u); return u;
}
// Wire one plan cut-out image: tap opens the location window (not the full plans), press and hold shows it large.
function snipWire(im, d) { im.onclick = e => { e.stopPropagation(); showLocation(d); }; peekable(im, () => snip(d, 900, 2.4)); }
let snipObs = null;
function snipWatch(root) {
  if (snipObs) snipObs.disconnect();
  const fill = async im => { if (im.dataset.done) return; im.dataset.done = 1; const d = S.defects.find(x => x.id === im.dataset.sn); if (!d) return; try { im.src = await snip(d, 120); snipWire(im, d); } catch (e) { im.remove(); } };
  const L = [...root.querySelectorAll('img.snip[data-sn]')]; if (!L.length) return;
  if (!('IntersectionObserver' in window)) { L.slice(0, 60).forEach(fill); return; }
  snipObs = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { snipObs.unobserve(e.target); fill(e.target); } }), { rootMargin: '300px' }); L.forEach(im => snipObs.observe(im));
}
// The words a person wrote on an item (a comment, or the note given with a status change), newest first.
const WF_LABELS = /^(Ready for inspection|Reopened and sent back|Accepted and closed|In progress|Completed and closed by the contractor|Disputed|Dispute agreed and closed): ([\s\S]+)$/;
const SYS_TXT = /^(Changed |Raised|Imported|Added from|Pin placed|Unit |Filled in|Site note|Status |Ticked|Marked|Handwritten|Resolution note|Category set|Ready for inspection\.|Reopened and sent back\.|Accepted and closed\.|In progress\.|Completed and closed)/i;
export function humanNotes(d) {
  return (d.history || []).slice().sort((a, b) => String(b.t || '').localeCompare(String(a.t || ''))).map(h => { const t = String(h.txt || ''), m = WF_LABELS.exec(t); if (m) return { h, label: m[1], text: m[2] }; if (!t.trim() || SYS_TXT.test(t)) return null; return { h, label: '', text: t }; }).filter(Boolean);
}
// The latest thing someone else said (so a contractor sees the reviewer's words and the reviewer sees the contractor's); failing that, the latest note of all.
// The item record shows the latest note from anyone, your own included. The reply dialogs (Comment, Ready for inspection, Reopen) show what you are answering instead.
export function lastNote(d, others) { const L = humanNotes(d); return (others && L.find(n => n.h.who !== S.user.name)) || L[0] || null; }
const lastNoteHtml = (d, title, others) => { const n = lastNote(d, others); return n ? `<div class="lastc"><div class="lch">${esc(title || 'Latest comment')} · ${esc(n.h.who || '')} · ${esc(nzDT(n.h.t))}${n.label ? ` <span class="hk">${esc(n.label)}</span>` : ''}</div><div class="lcrow"><div class="lct">${esc(n.text)}</div>${(n.h.photos || []).length ? `<div class="lcph"><img data-lcp="0" alt="Photo with this comment"><span class="phn">📷 ${n.h.photos.length}</span></div>` : ''}</div></div>` : ''; };
// Wire the photo on the latest comment: tap opens them all, press and hold peeks.
async function wireLastPhotos(root, d, others) { const n = lastNote(d, others), im = root && root.querySelector('img[data-lcp]'); if (!n || !im || !(n.h.photos || []).length) return; peekable(im); im.src = await photoSrc(n.h.photos[0]); im.onclick = e => { e.stopPropagation(); gallery(n.h.photos, 0, (d.id || '') + ' comment by ' + (n.h.who || '')); }; }
// A comment, or the note that goes with a change of status. The words are typed or spoken here, not on the main sheet.
let ND_FILES = [], noteDropRef = null;
export const noteDropOpen = () => !!(noteDropRef && $('ndDrop') && $('modal').classList.contains('show'));
export function noteDrop(fs) { if (noteDropRef) noteDropRef(fs); }
// A photo on a comment is named for what it is: item, unit, date and who added it (e.g. "MM-255 Unit 4 2026-11-16 by tony").
function cmPhotoName(d, n) { const u = d.unit ? (/^unit/i.test(String(d.unit)) ? d.unit : 'Unit ' + d.unit) : (d.general ? 'General' : ''); return [d.id || 'New item', u, todayISO(), 'by ' + (S.user.name || 'user')].filter(Boolean).join(' ') + (n > 1 ? ' (' + n + ')' : ''); }
function noteDialog(o) {
  const d = ED.d, con = can.contractor();
  modal(`<h2>${esc(o.title)}</h2><p class="note"><b>${esc(d.id)}</b> · ${esc(d.title || d.element || '')}</p>${lastNoteHtml(d, 'Last comment', true)}
    <label class="f">${esc(o.ask)}${o.required ? '' : ' <span class="muted small">(optional)</span>'}<div class="ndrow"><textarea id="ndTxt" rows="3" placeholder="${esc(o.ph || '')}"></textarea><button class="mic sm" id="ndMic" title="Hold to talk">🎤</button></div></label><p class="note small" id="ndSt">Type it, or hold the microphone and say it.</p><p><button class="mini" id="ndAi" title="Rewrites your note as a short, clear comment using the item, its history and any attached documents">✨ Tidy with AI</button> <button class="mini" id="ndUndo" style="display:none">↩ Back to my words</button></p><div id="ndQ" class="note small" style="display:none"></div>
    <div class="nddrop" id="ndDrop"><b>Attach to this ${o.warn ? 'note' : 'response'}</b> <span class="muted small">Drop files or photos here, or</span> <button class="mini" id="ndPick">choose files</button><input type="file" id="ndFiles" multiple hidden><div id="ndList"></div></div>
    ${!con && can.edit() ? `<label class="f small">On behalf of (when relaying an email or a verbal response)<select id="ndFor"><option value="">Myself</option>${peopleList().map(n => `<option>${esc(n)}</option>`).join('')}</select></label>` : ''}
    <div class="act"><button id="ndX">Cancel</button><button class="${o.warn ? 'warn' : 'go'}" id="ndGo">${esc(o.btn)}</button></div>`);
  wireLastPhotos($('mbox'), d, true);
  const st = (t, bad) => { $('ndSt').textContent = t; $('ndSt').style.color = bad ? '#a32222' : ''; };
  holdToTalk($('ndMic'), () => dictate($('ndTxt'), $('ndMic'), st, () => {}));
  $('ndX').onclick = () => { stopDictation(); closeModal(); };
  ND_FILES = []; const isPic = f => /^image\//.test(f.type) || /\.(jpe?g|png|webp)$/i.test(f.name);
  // Photos show as thumbnails; tap one to mark up where the issues still are. The marked-up copy replaces the original in the list.
  const drawList = () => { $('ndList').innerHTML = ND_FILES.map((f, i) => isPic(f) ? `<span class="chip ndpic"><img data-nm="${i}" alt="" style="height:64px;border-radius:6px;vertical-align:middle;cursor:pointer"> <button class="mini" data-nm="${i}">✏ Mark up</button> <span class="muted small">${esc(cmPhotoName(d, ND_FILES.slice(0, i + 1).filter(isPic).length))}</span><button data-nx="${i}">✕</button></span>` : `<span class="chip">📎 ${esc(f.name)}<button data-nx="${i}">✕</button></span>`).join('');
    $('ndList').querySelectorAll('[data-nx]').forEach(b => b.onclick = () => { ND_FILES.splice(+b.dataset.nx, 1); drawList(); });
    $('ndList').querySelectorAll('img[data-nm]').forEach(im => { const f = ND_FILES[+im.dataset.nm]; im.src = URL.createObjectURL(f); });
    $('ndList').querySelectorAll('[data-nm]').forEach(b => b.onclick = e => { e.preventDefault(); const i = +b.dataset.nm, f = ND_FILES[i]; if (!f) return; markup(URL.createObjectURL(f), async data => { const blob = await (await fetch(data)).blob(); ND_FILES[i] = new File([blob], f.name.replace(/\.[^.]+$/, '') + ' (marked up).jpg', { type: 'image/jpeg' }); drawList(); }, (d.id || 'Item') + ' photo ' + (i + 1)); }); };
  noteDropRef = fs => { for (const f of fs) { if (f.size > 19 * 1024 * 1024) { toast(f.name + ' is over 19 MB and was left out'); continue; } ND_FILES.push(f); } drawList(); };
  $('ndPick').onclick = e => { e.preventDefault(); $('ndFiles').click(); }; $('ndFiles').onchange = e => { noteDropRef([...e.target.files]); e.target.value = ''; };
  $('ndGo').onclick = async () => { stopDictation(); let txt = $('ndTxt').value.trim(); const forWho = $('ndFor') ? $('ndFor').value : ''; if (o.required && !txt && !ND_FILES.length) { st(o.need || 'Add a short note first.', true); $('ndTxt').focus(); return; }
    const fs = ND_FILES.slice(); ND_FILES = []; noteDropRef = null; closeModal();
    if (fs.length) { // the files go onto the item, and the comment records them as its appendix
      const isImg = f => /^image\//.test(f.type) || /\.(jpe?g|png|heic|webp)$/i.test(f.name), im = fs.filter(isImg), docs = fs.filter(f => !isImg(f));
      // Photos belong to this comment, not to the item's main photos; documents still go on the item.
      if (im.length && ED) { ED.cmPhotos = ED.cmPhotos || []; for (const f of im) { try { const ph = await newPhoto(f); ph.name = cmPhotoName(d, ED.cmPhotos.length + 1); ED.cmPhotos.push(ph); } catch (x) { toast('Could not read ' + f.name); } } }
      if (docs.length) await addFiles(docs);
      txt = txt || (im.length && !docs.length ? (im.length > 1 ? 'Photos attached' : 'Photo attached') : 'Supporting documents attached'); if (docs.length) txt += ' [Attached: ' + docs.map(f => f.name).join('; ') + ']'; }
    if ($('cmt')) $('cmt').value = txt; if ($('cmtFor')) $('cmtFor').value = forWho; await o.go(); };
  $('ndX').addEventListener('click', () => { ND_FILES = []; noteDropRef = null; });
  let raw = null; $('ndUndo').onclick = () => { if (raw != null) $('ndTxt').value = raw; $('ndUndo').style.display = 'none'; $('ndQ').style.display = 'none'; st('Your own words are back.'); };
  $('ndAi').onclick = async () => {
    stopDictation(); const note = $('ndTxt').value.trim(); if (!note && !ND_FILES.length) return st('Say or type a note, or attach a document, first.', true);
    const btn = $('ndAi'); btn.disabled = true; btn.textContent = 'Reading…'; st('The AI is reading the item' + (ND_FILES.length ? ' and the attached documents…' : '…'));
    try {
      let docs = '', img = '';
      for (const f of ND_FILES.slice(0, 5)) { try {
          if (/\.pdf$/i.test(f.name) || f.type === 'application/pdf') { const g = await pdfDigest(await f.arrayBuffer()); docs += `\n[Document: ${f.name}, ${g.pages} page${g.pages === 1 ? '' : 's'}] ${g.text || '(scanned: see the page image if provided)'}`; if (!img && g.image) img = g.image; }
          else if (/^image\//.test(f.type) || /\.(jpe?g|png|webp)$/i.test(f.name)) { docs += `\n[Photo: ${f.name}]`; if (!img) img = await compressImage(f, 1700, 0.8); }
          else if (/\.(txt|csv|md)$/i.test(f.name)) docs += `\n[Document: ${f.name}] ${(await f.text()).slice(0, 4000)}`;
          else docs += `\n[Document: ${f.name}] (this file type could not be read)`; } catch (e) { docs += `\n[Document: ${f.name}] (could not be read)`; } }
      const hist = (d.history || []).slice().sort((a, b) => String(a.t || '').localeCompare(String(b.t || ''))).slice(-14).map(h => `${nzDate(dayOf(h.t))} ${h.who || ''}: ${String(h.txt || '').slice(0, 400)}`).join('\n');
      const prompt = `${COMMENT_SKILL}\n\n${S.project.aiContext ? 'PROJECT KNOWLEDGE:\n' + S.project.aiContext + '\n\n' : ''}THE DEFECT\nReference: ${d.id}\nTitle: ${d.title || d.element || ''}\nLocation: ${locText(d) || ''}\nDescription: ${d.desc || ''}\nAction required: ${d.action || ''}\nCurrent status: ${d.status || ''}\nResponsible: ${d.responsible || ''}\n\nTHE HISTORY\n${hist || '(none)'}\n\nTHE NOTE\n${note || '(nothing said; rely on the documents)'}\n\nON BEHALF OF: ${($('ndFor') && $('ndFor').value) || 'the user (' + S.user.name + ')'}\nTHIS COMMENT ACCOMPANIES: ${o.title}\n\nDOCUMENTS${docs || '\n(none attached)'}`;
      const out = await aiCall(prompt, typeof img === 'string' ? img : (img && img.dataUrl) || '');
      let j; try { j = JSON.parse(String(out).replace(/^```(?:json)?\s*|\s*```$/g, '')); } catch (e) { const m = /\{[\s\S]*\}/.exec(String(out)); j = m ? JSON.parse(m[0]) : null; }
      if (!j || !j.comment) throw new Error('The AI did not return a comment. Your words are unchanged.');
      const clean = t => String(t || '').replace(/\u2014/g, ', ').trim(), kp = (j.keyPoints || []).map(clean).filter(Boolean).slice(0, 4);
      raw = $('ndTxt').value; $('ndTxt').value = clean(j.comment) + (kp.length ? '\nKey points: ' + kp.join('; ') + '.' : ''); $('ndTxt').rows = Math.min(8, 3 + kp.length); $('ndUndo').style.display = '';
      const q = (j.queries || []).map(clean).filter(Boolean); $('ndQ').style.display = q.length ? '' : 'none'; $('ndQ').innerHTML = q.length ? '<b>Check before saving:</b><br>' + q.map(esc).join('<br>') : '';
      st('Tidied by ' + ((aiCall.last && aiCall.last.via) || 'AI') + '. Read it, edit if needed, then save.' + (aiCall.note ? ' ' + aiCall.note : ''));
    } catch (e) { st(e.message === 'nokey' ? 'Set up the AI helper first (Menu > AI).' : e.message === 'offline' ? 'No connection: the AI could not be reached. Your words are unchanged.' : e.message, true); }
    finally { btn.disabled = false; btn.textContent = '✨ Tidy with AI'; }
  };
  setTimeout(() => $('ndTxt') && !isMobile() && $('ndTxt').focus(), 60);
}
// One "Add photo" tile: on a phone it offers the camera or the gallery; on a computer it goes straight to the files.
function addPhotoMenu() {
  if (!isMobile()) { $('fPhoto').click(); return; }
  const old = document.querySelector('.phsheet'); if (old) old.remove();
  const m = document.createElement('div'); m.className = 'phsheet'; m.innerHTML = '<div class="phs"><b>Add photo</b><button data-k="cam">📷 Take a photo</button><button data-k="gal">🖼 Choose from gallery</button><button data-k="x" class="x">Cancel</button></div>'; document.body.appendChild(m);
  m.onclick = e => { const b = e.target.closest('button'); if (e.target !== m && !b) return; m.remove(); if (b && b.dataset.k !== 'x') $(b.dataset.k === 'cam' ? 'fCam' : 'fPhoto').click(); };
}
// Press and hold a photo to see it large; let go and it closes. A quick tap still does what it did before.
function peekable(im, big) {
  if (im._peek) return; im._peek = 1; let t = null, ov = null, sx = 0, sy = 0, last = 0;
  // blur counts only when the whole window loses focus (switching apps). A button or text box losing focus as the photo is pressed must not end the hold.
  const end = e => { if (e && e.type === 'blur' && e.target !== window) return; clearTimeout(t); t = null; ['pointerup', 'pointercancel', 'touchend', 'touchcancel', 'mouseup', 'blur'].forEach(n => window.removeEventListener(n, end, true)); if (ov) { ov.remove(); ov = null; last = Date.now(); } };
  const show = () => { if (!im.src) return; ov = document.createElement('div'); ov.className = 'peek'; ov.innerHTML = '<img alt=""><span>Let go to close</span>'; ov.firstChild.src = im.src; document.body.appendChild(ov); if (big) Promise.resolve(big()).then(u => { if (u && ov) ov.firstChild.src = u; }).catch(() => {}); try { navigator.vibrate && navigator.vibrate(15); } catch (x) {} };
  im.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse' && e.button !== 0) return; sx = e.clientX; sy = e.clientY; clearTimeout(t); t = setTimeout(show, 300);
    // the lift is watched on the whole window, so the finger can wander anywhere once the photo is up
    ['pointerup', 'touchend', 'touchcancel', 'mouseup', 'blur'].forEach(n => window.addEventListener(n, end, true)); });
  // before the photo is up, a real drag means the person is scrolling the list: cancel. After it is up, movement is ignored.
  im.addEventListener('pointermove', e => { if (!ov && t && Math.hypot(e.clientX - sx, e.clientY - sy) > 14) { clearTimeout(t); t = null; } });
  im.addEventListener('pointercancel', () => { if (!ov) end(); });   // the browser took the touch for scrolling before the photo came up
  // once the photo is up, stop the page scrolling under the finger (that is what used to close it)
  im.addEventListener('touchmove', e => { if (ov && e.cancelable) e.preventDefault(); }, { passive: false });
  im.addEventListener('contextmenu', e => e.preventDefault());
  im.addEventListener('click', e => { if (Date.now() - last < 600) { e.stopImmediatePropagation(); e.stopPropagation(); e.preventDefault(); } }, true);
}
export async function gallery(photos, i, title) {
  photos = (photos || []).slice(); if (!photos.length) return; let n = i || 0, sx = null;
  const g = document.createElement('div'); g.className = 'gal'; g.innerHTML = `<div class="galh"><span id="galT"></span><span class="galb"><button id="galD" title="Download this photo" aria-label="Download this photo">⤓</button><button id="galX" title="Close">✕</button></span></div><img id="galI" alt="" draggable="false"><button class="gnav l" id="galP">‹</button><button class="gnav r" id="galN">›</button>`; document.body.appendChild(g);
  const show = async () => { n = (n + photos.length) % photos.length; g.querySelector('#galT').textContent = (title ? title + ' · ' : '') + 'photo ' + (n + 1) + ' of ' + photos.length; g.querySelector('#galI').src = await photoSrc(photos[n]); g.querySelectorAll('.gnav').forEach(b => b.style.display = photos.length > 1 ? '' : 'none'); };
  const close = nav => { if (!g.isConnected) return; g.remove(); document.removeEventListener('keydown', key); if (nav !== true) Nav.closed('gallery'); }, key = e => { if (e.key === 'Escape') close(); if (e.key === 'ArrowRight') { n++; show(); } if (e.key === 'ArrowLeft') { n--; show(); } };
  Nav.open('gallery', () => close(true)); g.querySelector('#galX').onclick = () => close(); g.querySelector('#galD').onclick = e => { e.stopPropagation(); saveImage(g.querySelector('#galI').src, (title || 'Photo') + ' photo ' + ((n % photos.length + photos.length) % photos.length + 1) + ' ' + todayISO()); }; g.querySelector('#galP').onclick = e => { e.stopPropagation(); n--; show(); }; g.querySelector('#galN').onclick = e => { e.stopPropagation(); n++; show(); };
  g.onclick = e => { if (e.target === g) close(); }; document.addEventListener('keydown', key);
  g.addEventListener('pointerdown', e => { sx = e.clientX; }); g.addEventListener('pointerup', e => { if (sx != null && Math.abs(e.clientX - sx) > 50 && photos.length > 1) { n += e.clientX < sx ? 1 : -1; show(); } sx = null; });
  show();
}
// History: every entry shows who and when; a change of status shows the old and new status in their own colours.
const WF_TO = [[/^Ready for inspection/i, 'Ready for review'], [/^(Accepted and closed|Completed and closed|Dispute agreed)/i, 'Closed'], [/^Disputed/i, 'Disputed'], [/^Reopened/i, 'Open'], [/^In progress/i, 'In progress'], [/^Ticked on the site sheet|^Marked "/i, null]];
// Due dates: new items get the project's default (working days); open items without one can be given it in one go.
export function dueDialog() {
  const p = S.project, open = S.defects.filter(d => ['Open', 'In progress', 'Disputed'].includes(d.status)), none = open.filter(d => !d.targetDate);
  modal(`<h2>📅 Due dates</h2><p>New items are due a set number of working days after they are raised (weekends are skipped; public holidays are not). Items past their due date show as Overdue, in the list and in the contractor's daily email.</p>
  <label class="f">Working days to complete an item<input type="number" id="ddN" min="1" max="60" value="${esc(p.dueDays || 7)}"></label>
  <div class="opt"><input type="radio" name="ddW" id="ddW0" value="none" checked><label for="ddW0">Give the ${none.length} open items with no due date one, counted from today (due <b id="ddD"></b>)</label></div>
  <div class="opt"><input type="radio" name="ddW" id="ddW1" value="all"><label for="ddW1">Reset all ${open.length} open items to that date</label></div>
  <div class="opt"><input type="radio" name="ddW" id="ddW2" value="keep"><label for="ddW2">Only change the default for new items</label></div>
  <p class="note" id="ddSt"></p><div class="act"><button id="ddX">Cancel</button><button class="go" id="ddGo">Apply</button></div>`);
  const upd = () => { $('ddD').textContent = nzDate(addWorkDays(todayISO(), +$('ddN').value || 7)); }; upd(); $('ddN').oninput = upd; $('ddX').onclick = closeModal;
  $('ddGo').onclick = async () => { const n = Math.max(1, Math.min(60, +$('ddN').value || 7)), w = document.querySelector('[name=ddW]:checked').value, due = addWorkDays(todayISO(), n), L = w === 'all' ? open : w === 'none' ? none : [], t = new Date().toISOString();
    $('ddGo').disabled = true; let k = 0;
    try { if (n !== (p.dueDays || 7)) { await S.store.updateProject(p.id, { dueDays: n }); p.dueDays = n; }
      for (const d of L) { $('ddSt').textContent = `Updating ${++k} of ${L.length}…`; await S.store.updateDefect(p.id, d.id, { targetDate: due, updated: t, updatedBy: S.user.email }, [{ t, who: S.user.name, txt: `Changed target date ${nzDate(due)}.` }]); d.targetDate = due; }
      closeModal(); render(); toast(L.length ? `${L.length} items now due ${nzDate(due)}` : 'Saved', 5000); } catch (e) { $('ddGo').disabled = false; toast('Stopped after ' + k + ': ' + e.message, 7000); } };
}
// The server-stamped change log for one item (admins): when, who, what. Entries cannot be edited or removed.
export async function serverLog(id) {
  const b = busy('Reading the server log…'); let L = [];
  try { L = await S.store.listLog(S.project.id, id); } catch (e) { b.done(); return toast('Could not read the log: ' + e.message, 6000); } b.done();
  modal(`<h2>Server log: ${esc(id)}</h2><p class="note">Every change saved since the log was switched on (v2.96), stamped by the server with its own time and the signed-in person. Nobody can edit or delete an entry. Earlier changes are in the History.</p>
  ${L.length ? `<table class="t small"><tr><th>When (server time)</th><th>Who</th><th>What</th></tr>${L.map(x => `<tr><td>${esc(nzDT(x.at || x.clientAt))}</td><td>${esc(x.name || '')}<br><span class="muted">${esc(x.email || '')}</span></td><td><b>${esc(x.op || '')}</b> ${esc((x.fields || []).join(', '))}${(x.notes || []).filter(Boolean).length ? '<br>' + x.notes.filter(Boolean).map(esc).join('<br>') : ''}${Object.keys(x.values || {}).length ? `<details><summary>Values</summary>${Object.entries(x.values).map(([k, v]) => `<div><b>${esc(k)}</b>: ${esc(v)}</div>`).join('')}</details>` : ''}</td></tr>`).join('')}</table>` : '<p class="muted">No entries yet for this item.</p>'}
  <div class="act"><button id="slX">Close</button></div>`, true);
  $('slX').onclick = closeModal;
}
export function histHtml(h) {
  const txt = String(h.txt || ''); let from = h.st && h.st[0], to = h.st && h.st[1];
  if (!to) { const m = txt.match(/status ([^→;.]+?) → ([^;.]+)/i); if (m) { from = m[1].trim(); to = m[2].trim(); } }
  if (!to) { const w = WF_TO.find(x => x[0].test(txt)); if (w && w[1]) to = w[1]; }
  const raised = /^Raised|^Imported|^Added from/i.test(txt); if (!to && raised) { const m = txt.match(/Status ([^.]+)\./); if (m) to = m[1].trim(); }
  const pill = s => `<span class="pill" style="background:${SCOL[s] || '#888'}">${esc(s)}</span>`;
  const sys = /^(Changed |Raised|Imported|Added from|Pin placed|Unit |Filled in|Site note|Status |Ticked|Marked|Handwritten|Resolution note|Description edited|Action required edited)/i.test(txt) || to;
  let body = esc(txt).replace(/status [^→;.]+? → [^;.]+(; |\.)?/i, '').replace(/(^|; |Changed )([a-z ]+?) ([^;→]+?) → ([^;.]+)/gi, (m0, pre, k, a, b) => `${pre}<b>${k}</b> <s>${a}</s> → <b>${b}</b>`).replace(/^Changed \.?$/, '').trim();
  return `<div class="h ${sys ? 'sys' : 'cm'}" style="--c:${to ? (SCOL[to] || '#888') : sys ? '#c9ced6' : '#2f6fd0'}"><div class="hh"><b>${esc(nzDT(h.t))}</b> · ${esc(h.who || '')}${raised ? ' <span class="hk">raised</span>' : !sys ? ' <span class="hk c">comment</span>' : ''}</div>${to ? `<div class="hs">${from ? pill(from) + ' <span class="ar">→</span> ' : '<span class="ar">now</span> '}${pill(to)}</div>` : ''}${body ? `<div class="ht">${body}</div>` : ''}${h.was != null || h.now != null ? `<div class="hdiff"><div><span>Before</span>${esc(h.was || '') || '<i>blank</i>'}</div><div><span>After</span>${esc(h.now || '') || '<i>blank</i>'}</div></div>` : ''}${(h.photos || []).length ? `<div class="hph">${h.photos.map(p => `<figure><img data-hp="${esc(p.id)}" alt="${esc(p.name || 'Photo with this comment')}"><figcaption>${esc(p.name || '')}</figcaption></figure>`).join('')}</div>` : ''}</div>`;
}
// On the plan, say when a filter is hiding pins, and offer to clear it there and then.
const DEF_STATUS = ['Open', 'In progress', 'Ready for review', 'Disputed'];
function activeFilterNames() {
  const F = S.F, on = Object.keys(F_NAMES).filter(k => F[k]).map(k => (F_NAMES[k] ? F_NAMES[k] + ' ' : '') + mTxt(F[k]));
  if (F.q) on.unshift('search "' + F.q + '"'); if (F.review) on.push('to check'); if (F.toReview) on.push('for me to inspect');
  const st = [...F.status]; if (!F.review && !F.toReview && (st.length !== DEF_STATUS.length || !DEF_STATUS.every(x => F.status.has(x)))) on.push('status ' + (st.length ? st.join(', ') : 'none'));
  return on;
}
function planFilterBar(onPlan, ids) {
  let bar = $('pfBar'); if (!bar) { bar = document.createElement('div'); bar.id = 'pfBar'; bar.className = 'pfbar'; $('planPane').insertBefore(bar, $('vp')); }
  const on = activeFilterNames(); if (!on.length) { bar.style.display = 'none'; return; }
  const shown = onPlan.filter(d => ids.has(d.id)).length, open = onPlan.filter(d => d.status !== 'Closed').length;
  const st = S.F.status, rv = S.F.review, tr = S.F.toReview; S.F.status = new Set(S.project.statuses); S.F.review = S.F.toReview = false; let any; try { any = filtered(); } finally { S.F.status = st; S.F.review = rv; S.F.toReview = tr; }
  const all = filtered(), unp = all.filter(d => !d.plan || d.x == null).length, byS = S.project.statuses.map(x => [x, any.filter(d => d.status === x).length]).filter(x => x[1]);
  bar.innerHTML = `<span>⚑ <b>Filter on</b>: ${esc(on.join(' · '))}<br><small><b>Whole project: ${all.length} item${all.length === 1 ? '' : 's'} match</b>${unp ? ' (' + unp + ' not pinned)' : ''} · ${shown} on this plan${open !== onPlan.length ? ' (' + open + ' of ' + onPlan.length + ' pins not closed)' : ''}</small><br><span class="pfst">${byS.map(([x, n]) => `<i style="background:${SCOL[x]}"></i>${esc(x)} <b>${n}</b>`).join(' ')}${any.length ? ` <span class="muted">· ${any.length} in total, all statuses</span>` : ''}</span></span><button id="pfClr">Clear filter</button>`;
  bar.style.display = ''; $('pfClr').onclick = () => $('clr').click();
}
function renderPins() {
  if (HOOK.pins) return HOOK.pins(PV);
  if (!PV || !S.project) return; const ids = new Set(filtered().map(d => d.id));
  const onPlan = S.defects.filter(d => (d.plan === S.curPlan && d.x != null) || (d.plan2 === S.curPlan && d.x2 != null)); planFilterBar(onPlan, ids);
  PV.setPins(onPlan.filter(d => ids.has(d.id)).map(d => ({ id: d.id, x: d.plan === S.curPlan ? d.x : d.x2, y: d.plan === S.curPlan ? d.y : d.y2, colour: SCOL[d.status] || '#999', label: pinLabel(d), sel: S.sel === d.id, title: d.id + ' ' + (d.title || '') })));
}

/* ================================================================ plans */
let placing = null;
export const lvlRank = l => { const t = String(l).toLowerCase(); if (/base|b\d/.test(t)) return -1; if (/ground|^g$|^gf/.test(t)) return 0; const m = t.match(/\d+/); return m ? +m[0] : /first/.test(t) ? 1 : /second/.test(t) ? 2 : /roof/.test(t) ? 99 : 50; };
export const lvlShort = l => { const t = String(l).toLowerCase(); if (/ground|^g$|^gf/.test(t)) return 'G'; if (/base/.test(t)) return 'B'; if (/roof/.test(t)) return 'Roof'; const m = t.match(/\d+/); return m ? m[0] : /first/.test(t) ? '1' : /second/.test(t) ? '2' : String(l); };
function markTabs() {
  const pt = $('plantabs'), p = S.plans.find(x => x.id === S.curPlan); if (!pt) return;
  pt.querySelectorAll('[data-p]').forEach(b => b.classList.toggle('on', b.dataset.p === S.curPlan));
  const isFloor = p && p.block && p.level && p.kind !== 'elevation' && pt.querySelector('[data-blk]'); if (isFloor) S.lastFloor = p.id;
  pt.querySelectorAll('[data-blk]').forEach(b => b.classList.toggle('on', !!isFloor && b.dataset.blk === String(p.block)));
  pt.querySelectorAll('[data-lvl]').forEach(b => b.classList.toggle('on', !!isFloor && b.dataset.lvl === String(p.level)));
  const se = $('ptElev'); if (se) { se.value = ''; }
  // on an elevation the strip turns into one tap per elevation, so an exterior walk-round can flick between them
  const onEl = !!(p && p.kind === 'elevation' && pt.querySelector('.pte')); pt.classList.toggle('elev', onEl);
  pt.querySelectorAll('[data-el]').forEach(b => { const on = b.dataset.el === S.curPlan; b.classList.toggle('on', on); if (on && onEl) requestAnimationFrame(() => b.scrollIntoView({ block: 'nearest', inline: 'nearest' })); });
}
function renderPlanTabs() {
  const pt = $('plantabs');
  const gOf = p => p.kind === 'elevation' ? 'elev' : (p.group || (/site|landscape|locality|survey/i.test(p.name || '') ? 'site' : 'floor')); let lastG = null;
  const gr = { floor: 0, site: 1, elev: 2 };
  const sorted = S.plans.slice().sort((a, b) => gr[gOf(a)] - gr[gOf(b)]);
  const tabBtn = p => { const g = gOf(p); return `<button data-p="${esc(p.id)}" class="pt-${g}${p.id === S.curPlan ? ' on' : ''}">${g === 'elev' ? '📐 ' : g === 'site' ? '🗺 ' : ''}${esc(p.name)}</button>`; };
  // Compact switcher: when every floor plan is one block on one level, two short rows of letters replace a long strip of sheet names.
  const fl = sorted.filter(p => gOf(p) === 'floor'), keyed = fl.length > 1 && fl.every(p => p.block && p.level) && new Set(fl.map(p => p.block + '|' + p.level)).size === fl.length;
  if (keyed) {
    const blocks = uniq(fl.map(p => p.block)).sort(natural), levels = uniq(fl.map(p => p.level)).sort((a, b) => lvlRank(a) - lvlRank(b)), others = sorted.filter(p => gOf(p) === 'site'), el = sorted.filter(p => gOf(p) === 'elev');
    const elShort = n => String(n).replace(/elevations?/gi, '').replace(/\bblocks?\b/gi, '').replace(/[()]/g, ' ').replace(/^[\s\-–:,]+|[\s\-–:,]+$/g, '').replace(/\s*\/\s*/g, '/').replace(/\s+/g, ' ').trim() || n;
    pt.innerHTML = `<span class="pte"><button id="ptBack" title="Back to the floor plans">⬚ Floor plans</button><span class="seg"><em>Elevations</em>${el.map(p => `<button data-el="${esc(p.id)}" title="${esc(p.name)}">${esc(elShort(p.name))}</button>`).join('')}</span></span><span class="ptf"><span class="seg"><em>Block</em>${blocks.map(b => `<button data-blk="${esc(b)}">${esc(String(b).replace(/^block\s*/i, ''))}</button>`).join('')}</span><span class="seg"><em>Level</em>${levels.map(l => `<button data-lvl="${esc(l)}" title="${esc(l)}">${esc(lvlShort(l))}</button>`).join('')}</span>` + (others.length ? '<span class="ptsep"></span>' + others.map(tabBtn).join('') : '') + (el.length ? `<span class="ptsep"></span><select id="ptElev" class="ptsel"><option value="">📐 Elevations (${el.length})</option>${el.map(p => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join('')}</select>` : '') + '</span>';
    pt.querySelectorAll('[data-el]').forEach(b => b.onclick = () => showPlan(b.dataset.el));
    $('ptBack').onclick = () => showPlan((fl.find(p => p.id === S.lastFloor) || fl[0]).id);
    const go = (b, l) => { const t = fl.find(p => p.block === b && p.level === l) || fl.find(p => p.block === b) || fl.find(p => p.level === l); if (t) showPlan(t.id); };
    const cur = () => fl.find(p => p.id === S.curPlan) || fl.find(p => p.id === S.lastFloor) || fl[0];
    pt.querySelectorAll('[data-blk]').forEach(b => b.onclick = () => go(b.dataset.blk, cur().level));
    pt.querySelectorAll('[data-lvl]').forEach(b => b.onclick = () => go(cur().block, b.dataset.lvl));
    if ($('ptElev')) $('ptElev').onchange = e => { if (e.target.value) showPlan(e.target.value); };
    markTabs();
  } else pt.innerHTML = (lastG = null, sorted.map(p => { const g = gOf(p), sep = lastG && g !== lastG ? '<span class="ptsep"></span>' : ''; lastG = g; return sep + tabBtn(p); }).join('')) +
    (S.plans.length ? '' : (can.admin() ? '<span class="muted small">No plans yet.</span><button class="act" id="bUpPlan">Upload plans</button>' : '<span class="muted small">No plans uploaded for this project yet.</span>'));
  let pinBtn = $('bPin'); if (!pinBtn) { pinBtn = document.createElement('button'); pinBtn.id = 'bPin'; pinBtn.className = 'pinfab'; $('planPane').appendChild(pinBtn); } pinBtn.textContent = '📍 Add pin'; pinBtn.classList.remove('on'); pinBtn.style.display = S.plans.length && can.raise() ? '' : 'none';
  pt.querySelectorAll('[data-p]').forEach(b => b.onclick = () => showPlan(b.dataset.p));
  if ($('bPin')) $('bPin').onclick = () => placing ? stopPlacing() : startPlacing({ mode: 'new' });
  if ($('bUpPlan')) $('bUpPlan').onclick = () => Admin.plansDialog();
}
export async function showPlan(id, focus) {
  if (Admin.zoneActive() && id !== S.curPlan) { if (!(await Admin.zoneSwitch(id))) return; }
  S.curPlan = id; const p = S.plans.find(x => x.id === id) || null;
  markTabs();
  // Alternative views of the same sheet (ceiling plan, wall plan, cladding elevations…). Pins dropped on a view take its surface.
  S.view = S.view || {}; const views = planViews(p), vkey = views.some(v => v.key === S.view[p && p.id]) && !can.contractor() ? S.view[p.id] : 'floor', cur = views.find(v => v.key === vkey) || views[0];
  let src = p ? await imgUrl(cur.img) : '';
  if (p && cur.path && S.store.freshUrl && !(await imgOk(src))) { const nu = await S.store.freshUrl(cur.path); if (nu && nu !== cur.img) { src = await imgUrl(nu); fixPlanLink(p, cur.key, nu); } }
  await PV.setPlan(p, src); PV.setZonesVisible(false); PV.setImageFit(cur.key === 'floor' ? null : ((cur.grids && cur.grids.length && p.grids && p.grids.length) ? Faces.gridFit(p.grids, cur.grids) : Faces.saneFit(cur.fit)));
  let rb = $('bRcp'); if (!rb) { rb = document.createElement('div'); rb.id = 'bRcp'; rb.className = 'viewbar'; $('planPane').appendChild(rb); }
  rb.style.display = p && views.length > 1 && !can.contractor() ? '' : 'none'; rb.classList.toggle('hidden', rb.style.display === 'none');
  rb.innerHTML = views.map(v => `<button data-view="${esc(v.key)}" class="${v.key === vkey ? 'on' : ''}">${esc(v.name)}</button>`).join('');
  rb.querySelectorAll('button').forEach(b => b.onclick = () => { S.view[S.curPlan] = b.dataset.view; showPlan(S.curPlan); });
  // elevations that look at this floor plan: one button each, opening the sheet zoomed to that face
  let eb = $('bElev'); if (!eb) { eb = document.createElement('div'); eb.id = 'bElev'; eb.className = 'viewbar elevbar'; $('planPane').appendChild(eb); }
  const elevs = p ? S.plans.flatMap(ep => (ep.kind === 'elevation' ? ((ep.links && ep.links.length) ? ep.links : (ep.link ? [ep.link] : [])) : []).filter(l => l.planId === p.id).map(l => ({ ep, l }))) : [];
  const backTo = p && p.kind === 'elevation' ? [...new Set(((p.links && p.links.length) ? p.links : (p.link ? [p.link] : [])).map(l => l.planId))].map(id => S.plans.find(q => q.id === id)).filter(Boolean) : [];
  eb.style.display = (elevs.length || backTo.length) ? '' : 'none'; eb.classList.toggle('hidden', eb.style.display === 'none');
  eb.innerHTML = elevs.map((x, i) => `<button data-el="${i}" title="${esc(x.ep.name)}">📐 ${esc(x.l.face || x.ep.face || 'Elevation')}</button>`).join('') + backTo.map(fp => `<button data-fp="${esc(fp.id)}">⬚ ${esc(fp.name)}</button>`).join('');
  eb.querySelectorAll('[data-el]').forEach(b => b.onclick = async () => { const x = elevs[+b.dataset.el]; await showPlan(x.ep.id); if (x.l.band) { const bx = x.l.bandX || [0, 1]; PV.zoomTo(bx[0], x.l.band[0], bx[1], x.l.band[1]); } });
  eb.querySelectorAll('[data-fp]').forEach(b => b.onclick = () => showPlan(b.dataset.fp));
  // on a phone the sheet buttons fold away behind one chip so they do not cover the drawing
  let vt = $('vbToggle'); if (!vt) { vt = document.createElement('button'); vt.id = 'vbToggle'; vt.className = 'vbtoggle'; $('planPane').appendChild(vt); vt.onclick = () => { const on = $('planPane').classList.toggle('vbopen'); vt.classList.toggle('on', on); }; }
  const nb = elevs.length + backTo.length; vt.style.display = nb ? '' : 'none'; vt.textContent = p && p.kind === 'elevation' ? '⬚ Floor plans' : '📐 Elevations (' + (elevs.length + backTo.length) + ')'; $('planPane').classList.remove('vbopen'); vt.classList.remove('on');
  if (Admin.zoneActive()) { await Admin.zoneEditor(PV); }
  renderPins(); if (isMobile() && focus) setTab('plan');
  if (focus && focus.x != null) requestAnimationFrame(() => PV.focus(focus.x, focus.y));
}
export function startPlacing(pl) {
  placing = pl;
  if (pl.mode === 'queue') { PV.setMode('place', pl.html + '<button id="bnSkip">Skip</button><button id="bnStop">Stop</button>'); $('bnSkip').onclick = () => { stopPlacing(); pl.resolve('skip'); }; $('bnStop').onclick = () => { stopPlacing(); pl.resolve('stop'); }; return; } PV.setMode('place', (pl.mode === 'pick' ? esc(pl.banner || 'Tap the point') : pl.mode === 'new' ? 'Tap the plan where the defect is' : 'Tap the plan to set the location of ' + esc(pl.draft.id)) + '<button id="bnC">Cancel</button>');
  $('bnC').onclick = () => { const p = placing; stopPlacing(); if (p && p.mode === 'pick') p.resolve(null); else if (p && p.draft) openEditor(p.draft, p.isNew, true); };
  if ($('bPin')) { $('bPin').classList.add('on'); $('bPin').textContent = '✕ Cancel pin'; }
}
export function stopPlacing() { placing = null; PV.setMode('view'); if ($('bPin')) { $('bPin').classList.remove('on'); $('bPin').textContent = '📍 Add pin'; } }
// Views of a plan: the floor plan itself plus any attached sheets (ceiling, walls, cladding). rcpImg is the older single-view field.
export function planViews(p) {
  if (!p) return [{ key: 'floor', name: 'Floor', surface: 'Floor', img: '' }];
  const v = [{ key: 'floor', name: 'Floor', surface: p.surface || 'Floor', img: p.img, path: p.path }];
  if (p.rcpImg && !(p.views || []).some(x => x.key === 'ceiling')) v.push({ key: 'ceiling', name: 'Ceiling', surface: 'Ceiling', img: p.rcpImg, path: p.rcpPath });
  (p.views || []).forEach(x => v.push(x));
  return v;
}
export const VIEW_TYPES = [['ceiling', 'Ceiling plan (RCP)', 'Ceiling'], ['walls', 'Wall plan / internal elevations', 'Wall'], ['cladding', 'Cladding / external elevations', 'Exterior cladding'], ['framing', 'Framing plan', 'Wall'], ['roof', 'Roof plan', 'Roof'], ['services', 'Services plan', 'Services'], ['joinery', 'Joinery / fit-out plan', 'Joinery']];
// Elevation -> floor plan mapping. An elevation plan carries link = { planId, a:[x,y], b:[x,y], ea, eb }: points a and b on the floor
// plan are the two ends of the building face, ea/eb the same two points as x fractions on the elevation image.
export function elevToFloor(ep, ex, ey) {
  const links = (ep.links && ep.links.length) ? ep.links : (ep.link ? [ep.link] : []);
  const inside = l => (!l.band || (ey >= l.band[0] && ey <= l.band[1])) && (!l.bandX || (ex >= l.bandX[0] && ex <= l.bandX[1]));
  const L = links.find(inside) || links.find(l => !l.band || (ey >= l.band[0] && ey <= l.band[1])) || links[0]; if (!L || !L.planId) return null; const fp = S.plans.find(q => q.id === L.planId); if (!fp) return null;
  let x, y, nx, ny;
  if (L.side && L.gmap && L.gmap.length >= 2) {
    // grid-mapped position along the face, dropped onto the stepped face path (or the straight a-b line when there is no path)
    const u = Faces.gridMap(L.gmap, ex); const pt = Faces.pathAt(L.path, L.side, u) || Faces.fromUV(L.side, u, Faces.toUV(L.side, L.a)[1]);
    x = pt[0]; y = pt[1]; const inw = Faces.inward(L.side); const nv = 1.5 / (Faces.isAlong(L.side) ? fp.h : fp.w); /* the pin sits on the line itself; only the unit lookup walks inwards */ nx = Faces.isAlong(L.side) ? 0 : inw * nv; ny = Faces.isAlong(L.side) ? inw * nv : 0;
  } else {
    const t = (ex - L.ea) / ((L.eb - L.ea) || 1); x = L.a[0] + t * (L.b[0] - L.a[0]); y = L.a[1] + t * (L.b[1] - L.a[1]);
    // nudge slightly inside the building so the point lands in the unit behind the face
    const dx = L.b[0] - L.a[0], dy = L.b[1] - L.a[1], len = Math.hypot(dx * fp.w, dy * fp.h) || 1; nx = -dy * fp.h / len * 10 / fp.w; ny = dx * fp.w / len * 10 / fp.h;
    // pick the side of the face that is inside the building: a unit boundary there, else towards the centre of the units
    const hitUnit = sgn => { const h = locate(fp.zones, x + sgn * nx * 3, y + sgn * ny * 3); return h && (h.unit || h.zone.kind === 'unit' || h.zone.kind === 'room'); };
    const units = (fp.zones || []).filter(z => z.kind === 'unit' && z.poly && z.poly.length > 2), ctr = units.length ? units.flatMap(z => z.poly).reduce((a, p) => [a[0] + p[0] / (units.length * 4), a[1] + p[1] / (units.length * 4)], [0, 0]) : [0.5, 0.5];
    const towards = ((ctr[0] - x) * nx + (ctr[1] - y) * ny) >= 0 ? 1 : -1;
    const sgn = hitUnit(1) && !hitUnit(-1) ? 1 : hitUnit(-1) && !hitUnit(1) ? -1 : towards; nx *= sgn; ny *= sgn;
  }
  const px = Math.max(0, Math.min(1, x + nx * 3)), py = Math.max(0, Math.min(1, y + ny * 3));
  // the unit behind the face: the first unit or room met walking inwards (a deck or porch in front of a unit still belongs to it)
  let hit = locate(fp.zones, px, py), k = 4; while (!(hit && (hit.unit || hit.room)) && k < 160) { hit = locate(fp.zones, x + nx * k, y + ny * k); k += 4; }
  // a few steps further usually reaches the room behind the wall (the unit outline sits on the wall, the room inside it)
  if (hit && hit.unit && !hit.room) { for (let j = k; j < k + 24; j += 4) { const h2 = locate(fp.zones, x + nx * j, y + ny * j); if (h2 && h2.room && String(h2.unit || hit.unit) === String(hit.unit)) { hit = h2; break; } } }
  return { planId: fp.id, x: px, y: py, face: [x, y], hit: hit || null };
}
// After a face line changes, every pin on that elevation is dropped onto the floor plan again from its elevation position.
// Unit and room are replaced only where they still hold what the pin filled in originally (hand edits are kept).
export async function remapElevationPins(epId) {
  const ep = S.plans.find(q => q.id === epId); if (!ep) return 0; let n = 0;
  for (const d of S.defects.filter(q => q.plan === epId && q.x != null)) {
    const m = elevToFloor(ep, d.x, d.y); if (!m) continue;
    const patch = { plan2: m.planId, x2: m.x, y2: m.y }; const fp = S.plans.find(q => q.id === m.planId), hit = m.hit || locate(fp.zones, m.x, m.y);
    const auto = d.autoLoc || {}; const nu = hit && hit.unit ? String(hit.unit) : '', nr = hit && hit.room ? hit.room : '';
    if (!d.unit || String(d.unit) === String(auto.unit || '')) patch.unit = nu || d.unit || '';
    if (!d.room || d.room === (auto.room || '')) patch.room = nr || d.room || '';
    if (fp.block && !d.block) patch.block = fp.block; if (fp.level && (!d.level || d.level === ep.level)) patch.level = fp.level;
    patch.autoLoc = { unit: patch.unit != null ? patch.unit : d.unit || '', room: patch.room != null ? patch.room : d.room || '' };
    const changed = Object.keys(patch).some(k => k !== 'autoLoc' && JSON.stringify(patch[k] ?? '') !== JSON.stringify(d[k] ?? ''));
    if (!changed) continue;
    try { await S.store.updateDefect(S.project.id, d.id, patch); Object.assign(d, patch); n++; } catch (e) { console.warn('remap', d.id, e); }
  }
  if (n) render();
  return n;
}
// A pin dragged to a new spot on the plan it sits on: location fields that the pin filled in follow it; hand-typed ones stay.
export async function movePin(id, x, y) {
  const d = S.defects.find(q => q.id === id); if (!d) return; const planId = d.plan === S.curPlan ? d.plan : (d.plan2 === S.curPlan ? d.plan2 : null); if (!planId) return;
  const w = JSON.parse(JSON.stringify(d)), auto = d.autoLoc || {};
  if (planId === d.plan) { applyZone(w, x, y, planId); }
  else { w.x2 = x; w.y2 = y; const fp = S.plans.find(q => q.id === planId), hit = locate(fp.zones, x, y) || {}; w.unit = hit.unit || ''; w.room = hit.room || ''; w.autoLoc = { unit: w.unit, room: w.room }; }
  const patch = { x: w.x, y: w.y, plan2: w.plan2 || null, x2: w.x2 ?? null, y2: w.y2 ?? null, autoLoc: w.autoLoc || null };
  if (!d.unit || String(d.unit) === String(auto.unit || '')) patch.unit = w.unit || ''; if (!d.room || d.room === (auto.room || '')) patch.room = w.room || '';
  if (w.item && (!d.item || d.item === auto.item)) patch.item = w.item;
  try { await S.store.updateDefect(S.project.id, id, patch); Object.assign(d, patch); render(); toast(`${id} moved${patch.unit ? ' · Unit ' + patch.unit : ''}${patch.room ? ' · ' + patch.room : ''}`, 2500); } catch (e) { toast('Could not move the pin: ' + friendly(e)); }
}
export function applyZone(d, x, y, planId) {
  const p = S.plans.find(q => q.id === planId); d.plan = planId; d.x = x; d.y = y;
  if (p.kind === 'elevation') {
    const m = elevToFloor(p, x, y); d.surface = d.surface && d.surface !== 'Floor' ? d.surface : 'Exterior cladding';
    if (m) { d.plan2 = m.planId; d.x2 = m.x; d.y2 = m.y; const fp = S.plans.find(q => q.id === m.planId), hit = m.hit || locate(fp.zones, m.x, m.y); d.block = fp.block || p.block || d.block; d.level = fp.level || p.level || d.level; if (hit) { if (hit.unit) d.unit = hit.unit; if (hit.room) d.room = hit.room; if (!d.level && hit.level) d.level = hit.level; } d.autoLoc = { unit: d.unit || '', room: d.room || '' }; d.zoneHit = [hit && hit.unit && 'Unit ' + hit.unit, hit && hit.room, d.surface, 'also pinned on ' + fp.name].filter(Boolean).join(', '); }
    else { d.plan2 = null; d.block = p.block || d.block; d.level = p.level || d.level; d.zoneHit = d.surface + ' (elevation not linked to a floor plan yet)'; }
    return;
  }
  d.plan2 = null;
  const hit = locate(p.zones, x, y);
  const cv = planViews(p).find(v => v.key === ((S.view || {})[planId] || 'floor')); if (cv && cv.key !== 'floor') d.surface = cv.surface; else if (!d.surface) d.surface = p.surface || 'Floor';
  if (hit) { if (hit.unit) d.unit = hit.unit; if (hit.room) d.room = hit.room; if (hit.item) d.item = hit.item; else if (hit.room) d.item = d.item || ''; d.block = hit.block || p.block || d.block; d.level = hit.level || p.level || d.level; d.autoLoc = { unit: d.unit || '', room: d.room || '', item: hit.item || '' }; d.zoneHit = [hit.unit && 'Unit ' + hit.unit, hit.room, hit.item, d.surface].filter(Boolean).join(', '); }
  else { d.block = p.block || d.block; d.level = p.level || d.level; d.zoneHit = ''; }
}
// Pins handed in from a file (for example a consultant's plan markups located on the drawings). Uses the same rules as dropping a pin by hand:
// an elevation pin also lands on the floor plan, unit and room are filled where empty, and hand-typed location text is kept.
export function pinPatch(d, planId, x, y, room, item, where) {
  let spot = null; if (x == null) { const z = findZone(d.unit, room == null ? d.room : room, item, where); if (!z) return null; spot = z; planId = z.plan.id; x = z.x; y = z.y; }
  const w = JSON.parse(JSON.stringify(d)), auto = d.autoLoc || {}; w.item = ''; applyZone(w, x, y, planId);
  const patch = { plan: planId, x, y, plan2: w.plan2 || null, x2: w.x2 ?? null, y2: w.y2 ?? null, autoLoc: w.autoLoc || null, surface: w.surface || d.surface || '', zoneHit: w.zoneHit || '' };
  if (!d.unit || String(d.unit) === String(auto.unit || '')) patch.unit = w.unit || ''; if (!d.room || d.room === (auto.room || '')) patch.room = w.room || '';
  if (!d.block && w.block) patch.block = w.block; if (!d.level && w.level) patch.level = w.level; if (w.item && !d.item) patch.item = w.item;
  return patch;
}
async function onPlace(x, y) {
  const pl = placing; stopPlacing();
  if (pl.mode === 'pick') { toast('✓ Point recorded', 1200); pl.resolve({ x, y }); return; }
  if (pl.mode === 'queue') { pl.resolve({ x, y, plan: S.curPlan }); return; }
  if (pl.mode === 'new') { const d = await newDefect(); applyZone(d, x, y, S.curPlan); openEditor(d, true, true); nextStep(); }
  else { applyZone(pl.draft, x, y, S.curPlan); openEditor(pl.draft, pl.isNew, true); if (pl.isNew) nextStep(); }
}
// Where a unit shows on the elevations: the middle of the stretch of elevation that lands in that unit, preferring its deck or patio face.
export function elevSpot(unit) {
  let best = null;
  for (const ep of S.plans) { if (ep.kind !== 'elevation') continue; const links = (ep.links && ep.links.length) ? ep.links : (ep.link ? [ep.link] : []);
    for (const L of links) { if (!L.band) continue; const bx = L.bandX || [0, 1], ey = (L.band[0] + L.band[1]) / 2, N = 160, all = [], deck = [];
      for (let i = 0; i <= N; i++) { const ex = bx[0] + (bx[1] - bx[0]) * i / N; let m = null; try { m = elevToFloor(ep, ex, ey); } catch (e) {} if (!m || m.planId !== L.planId || !m.hit || String(m.hit.unit) !== String(unit)) continue; all.push(ex); if (/deck|patio/i.test(m.hit.room || '')) deck.push(ex); }
      const use = deck.length >= 3 ? deck : all; if (use.length < 3) continue; const score = deck.length * 1000 + all.length;
      if (!best || score > best.score) best = { score, plan: ep, x: (use[0] + use[use.length - 1]) / 2, y: ey, face: L.face || ep.name };
    } }
  return best;
}
// Items waiting for a pin: walk through them one at a time. Each opens the plan for its unit (zoomed to the unit when it has an outline);
// tap where it is, or switch to another plan or elevation first. Skip leaves it for later, Stop ends the run.
export const unpinned = () => S.defects.filter(d => d.status !== 'Closed' && !d.general && (!d.plan || d.x == null)).sort((a, b) => natural(String(a.unit || 'zz'), String(b.unit || 'zz')) || natural(a.id, b.id));
export async function pinQueue() {
  const L = unpinned(); if (!L.length) return toast('Every open item has a pin'); if (!can.edit()) return toast('Your role cannot place pins');
  closeModal(); let done = 0, skipped = 0;
  for (let i = 0; i < L.length; i++) {
    const d = L[i]; setTab('plan');
    const z = d.unit ? findZone(d.unit, '') : null, bp = !z && d.block ? S.plans.find(p => p.kind !== 'elevation' && String(p.block || '').toUpperCase() === String(d.block).toUpperCase()) : null;
    const pid = z ? z.plan.id : bp ? bp.id : (S.curPlan || (S.plans[0] || {}).id); if (!pid) break; await showPlan(pid);
    if (!(z && z.zone && z.zone.poly)) requestAnimationFrame(() => PV.fit());
    if (z && z.zone && z.zone.poly) { const xs = z.zone.poly.map(q => q[0]), ys = z.zone.poly.map(q => q[1]); requestAnimationFrame(() => PV.zoomTo(Math.min(...xs) - 0.02, Math.min(...ys) - 0.02, Math.max(...xs) + 0.02, Math.max(...ys) + 0.02)); }
    const where = [d.unit && 'Unit ' + d.unit, d.room, d.ext && d.ext['Interior / exterior']].filter(Boolean).join(' · ');
    const ans = await new Promise(resolve => { startPlacing({ mode: 'queue', resolve, html: `<span class="pq"><b>${i + 1} of ${L.length} · ${esc(d.id)}${d.title ? ' · ' + esc(d.title) : ''}</b>${where ? '<br>' + esc(where) : ''}${d.desc ? '<br>' + esc(String(d.desc).slice(0, 400)) : ''}${d.action ? '<br><i>Action: ' + esc(String(d.action).slice(0, 160)) + '</i>' : ''}<span class="pqph" id="pqPh"></span><img id="pqBig" class="pqbig" alt="" hidden><br><small>Tap where it is. You can change plan first. Tap a photo to enlarge it.</small></span>` }); pqPhotos(d); });
    if (ans === 'stop') break; if (ans === 'skip') { skipped++; continue; }
    const patch = pinPatch(d, ans.plan, ans.x, ans.y); try { await S.store.updateDefect(S.project.id, d.id, { ...patch, needsPin: false }); Object.assign(d, patch, { needsPin: false }); done++; renderPins(); } catch (e) { toast('Could not save the pin: ' + friendly(e)); break; }
  }
  render(); const left = unpinned().length; modal(`<h2>Pinning</h2><p><b>${done}</b> pinned this run${skipped ? `, ${skipped} skipped` : ''}. <b>${left}</b> open item${left === 1 ? '' : 's'} still without a pin.</p><div class="act">${left ? '<button id="pqMore">Carry on</button>' : ''}<button class="go" id="pqOk">Done</button></div>`); $('pqOk').onclick = closeModal; if ($('pqMore')) $('pqMore').onclick = pinQueue;
}
// Photos of the item being pinned, in the banner: newest comment photos first, then the main ones. Tap one to enlarge, tap the large one to put it away.
async function pqPhotos(d) {
  const box = $('pqPh'), big = $('pqBig'); if (!box) return;
  const cm = (d.history || []).slice().sort((a, b) => String(b.t || '').localeCompare(String(a.t || ''))).flatMap(h => h.photos || []);
  const ph = [...cm, ...(d.photos || [])].filter(p => p && p.url).slice(0, 5); if (!ph.length) { box.innerHTML = '<br><small>No photo on this item.</small>'; return; }
  for (const p of ph) { try { const u = await imgUrl(p.thumb || p.url); if (!$('pqPh') || $('pqPh') !== box) return; const im = document.createElement('img'); im.src = u; im.alt = 'Photo'; im.onclick = async e => { e.stopPropagation(); big.src = await imgUrl(p.url); big.hidden = false; }; box.appendChild(im); } catch (e) {} }
  big.onclick = e => { e.stopPropagation(); big.hidden = true; };
}
// Ask the user to tap one point on a plan (used when linking an elevation to a floor plan).
export function pickPoint(planId, banner) { return new Promise(resolve => { setTab('plan'); showPlan(planId).then(() => startPlacing({ mode: 'pick', resolve, banner })); }); }
export function setTab(t) { if (t === 'plan' && isMobile() && !Nav.isOpen('plantab')) Nav.open('plantab', () => setTab('list')); if (t === 'list') Nav.closed('plantab'); $('main').className = 'tab-' + t; document.querySelectorAll('#mtabs button').forEach(b => b.classList.toggle('on', b.dataset.t === t)); if (t === 'plan') requestAnimationFrame(() => { if (!PV.pv.user) PV.fit(); }); }
// find a room boundary from a unit + room name (used after dictation, so the pin can be dropped automatically)
export function findZone(unit, room, item, where) {
  const r = String(room || '').toLowerCase().replace(/\s+\d+$/, ''), it = String(item || '').toLowerCase(), W = where || {};
  const plans = S.plans.filter(p => p.kind !== 'elevation' && (!W.block || String(p.block || '').toUpperCase() === String(W.block).toUpperCase()) && (!W.level || String(p.level || '').toLowerCase().startsWith(String(W.level).toLowerCase())));
  if (it && unit) for (const p of plans) for (const z of (p.zones || [])) { if (z.kind !== 'item' || !z.poly || !String(z.name || '').toLowerCase().startsWith(it)) continue; const c = centroid(z.poly), hit = locate(p.zones.filter(q => q.kind !== 'item'), c[0], c[1]) || {}; if (String(hit.unit) === String(unit) || String(z.unit) === String(unit)) return { plan: p, zone: z, x: c[0], y: c[1] }; }
  for (const p of plans) for (const z of (p.zones || [])) {
    if (!z.poly || z.kind === 'unit') continue; const c = centroid(z.poly); const hit = locate(p.zones, c[0], c[1]) || {};
    if (unit && String(hit.unit) !== String(unit)) continue; if (!unit && hit.unit) continue;
    if (r && String(z.name || '').toLowerCase().startsWith(r)) return { plan: p, zone: z, x: c[0], y: c[1] };
  }
  if (unit && W.strict) return null;
  if (unit) for (const p of S.plans) for (const z of (p.zones || [])) if (z.kind === 'unit' && String(z.unit) === String(unit)) { const c = centroid(z.poly); return { plan: p, zone: z, x: c[0], y: c[1], unitOnly: true }; }
  return null;
}
const centroid = poly => { let x = 0, y = 0; poly.forEach(p => { x += p[0]; y += p[1]; }); return [x / poly.length, y / poly.length]; };
const uniq = a => [...new Set(a.filter(Boolean).map(String))];
export function blockList() { return uniq([...(S.project.blocks || []), ...S.plans.map(p => p.block), ...S.plans.flatMap(p => (p.zones || []).map(z => z.block)), ...S.defects.map(d => d.block)]).sort(natural); }
export function levelList() { return uniq([...(S.project.levels || []), ...S.plans.map(p => p.level), ...S.plans.flatMap(p => (p.zones || []).map(z => z.level)), ...S.defects.map(d => d.level)]).sort(natural); }
// People on the project: members plus the responsible-party list, for "on behalf of".
export function peopleList() { const info = S.project.memberInfo || {}; return uniq([...Object.values(info).map(i => i.name || i.email), ...(S.project.responsible || [])]).sort(natural); }
export function unitInfo(u) { for (const p of S.plans) for (const z of (p.zones || [])) if (z.kind === 'unit' && String(z.unit) === String(u)) return { block: z.block || p.block, level: z.level || p.level }; return null; }

/* ================================================================ editor */
let ED = null;
export const FIELDS = ['subcontractor', 'source', 'dateRaised', 'block', 'level', 'unit', 'room', 'surface', 'item', 'element', 'title', 'desc', 'type', 'severity', 'trade', 'responsible', 'action', 'targetDate', 'status'];
export async function newDefect() {
  const p = S.project;
  const lastSrc = (S.local.srcBy || {})[p.id] || S.local.source;
  return { id: '', isNew: true, source: lastSrc && p.sources.includes(lastSrc) ? lastSrc : p.sources[0], dateRaised: todayISO(), raisedBy: S.user.name, block: '', level: '', unit: '', room: '', element: '', title: '', desc: '', type: p.types[0], severity: sevDefault(p), trade: p.trades[0], responsible: p.responsible[0], action: '', targetDate: addWorkDays(todayISO(), p.dueDays || 7), status: 'Open', plan: '', x: null, y: null, photos: [], history: [], transcript: '' };
}
export function openEditor(d, isNew, isDraft) {
  if (HOOK.item && !isNew && !isDraft && !HOOK.classic) return HOOK.item(d);
  const w = isDraft ? d : JSON.parse(JSON.stringify(d)); const p = S.project;
  ED = { d: w, isNew: !!isNew, orig: isNew ? null : S.defects.find(x => x.id === d.id), removed: ED && ED.d === d ? ED.removed : [] };
  const ro = !can.raise(), con = limited(w, isNew);   // a contractor's, client's or inspector's own items are theirs to edit
  const dis = ro || con ? 'disabled' : '', disW = ro || (con && !selfClose(w)) ? 'disabled' : '';   // wording of the contractor's own register items is theirs to correct
  $('edTitle').textContent = isNew ? 'New defect' : w.id;
  const units = [...new Set([...unitList(p), ...(w.unit ? [String(w.unit)] : [])])];
  const stat = con && can.contractor() ? p.statuses.filter(s => ['Open', 'In progress', 'Ready for review'].includes(s) || s === w.status || (s === 'Closed' && selfClose(w))) : con && can.client() ? [w.status] : p.statuses;
  $('edBody').innerHTML = `${w.aiPending ? '<div class="ainote show" id="aiWait">📵 Site note recorded out of coverage. The AI will fill in the form when the phone is back in service. You can still edit and pin it now.' + (w.transcript ? '<br><span class="muted">Spoken note: “' + esc(w.transcript) + '”</span>' : '') + ' <a href="#" id="aiWaitX">Already filled in? Clear this notice</a></div>' : ''}${w.aiReview ? '<div class="ainote show">✨ The AI filled this in from your site note while you were out of coverage. Check the fields, then Save to mark it checked.</div>' : ''}
  ${!ro && !con && (isNew || w.createdBy === S.user.email || (!w.createdBy && can.admin())) ? `<div class="dict">
    <div class="row1"><button class="mic" id="mic" title="Hold to talk"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 15a3 3 0 0 0 3-3V6a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.92V21h2v-2.08A7 7 0 0 0 19 12h-2z"/></svg></button>
    <textarea id="dt" placeholder="Hold the mic and say what is wrong, e.g. &quot;silicone to the shower tray is patchy and there is a gap behind the vanity, contractor to redo before handover&quot;. The pin gives the unit and room.">${esc(w.transcript || '')}</textarea></div>
    <div class="row2"><button class="ai" id="aiGo">✨ Interpret with AI</button><label><input type="checkbox" id="aiPh" checked> include first photo</label><span id="aiSt" class="muted"></span></div>
    <div class="ainote" id="aiNote"></div></div>` : ''}
  ${con && can.client() ? '<p class="note muted small">You can comment and add photos or files. Changes to this item are made by the person who raised it or the project team.</p>' : ''}${con && can.inspector() ? '<p class="note muted small">You can comment, add photos and files, and accept or reopen this item. Its wording stays as the person who raised it wrote it.</p>' : ''}
  ${con && can.contractor() ? `<p class="note muted small">${selfClose(w) ? 'This item is from your own register: you can correct its title and description, add photos and files, respond, and close it.' : 'You can add photos, attach files, add a response and mark the item ready for inspection. Other changes are made by the project team.'}</p>` : ''}
  ${!isNew && !ro ? workflowBar(w, con) : ''}
  <div class="grid">
    <label class="f full">Title ${!dis ? '<a href="#" id="edTyp" class="small" style="float:right">⚡ Typical defects</a>' : ''}<input name="title" value="${esc(w.title)}" ${disW} placeholder="Short name, e.g. Shower tray silicone incomplete"></label>
    <label class="f full">Description<textarea name="desc" ${disW}>${esc(w.desc)}</textarea></label>
    <label class="f full">Action required<textarea name="action" style="min-height:44px" ${dis}>${esc(w.action)}</textarea></label>
  </div>
  <h3 class="sec">Location</h3>
  <div class="locbox" id="locBox"><canvas id="locC" width="300" height="200"></canvas><div><div id="locT" style="margin-bottom:6px"></div>${!ro && !con && S.plans.length ? `<button class="${w.plan || w.general ? 'mini' : 'pinbig'}" id="setPin">📍 ${w.plan ? 'Move pin' : 'Pin it on the plan'}</button> ${w.plan ? '<button class="mini" id="clrPin">Remove pin</button>' : `<button class="mini ${w.general ? 'on' : ''}" id="genBtn" title="For something that applies across a building or the whole site, with no single place">${w.general ? '✓ General defect' : 'General defect (no single place)'}</button>`}` : ''}${w.plan && !ED.isNew ? ' <button class="mini" id="goPin">Show on plan</button>' : ''}<div class="note small" id="locNeed" style="display:none;color:#a32222;margin-top:6px">Pin it on the plan, or mark it as a general defect, before saving.</div></div></div>
  <details class="ext" id="locMore" ${!w.plan && (w.unit || w.room || w.block) ? 'open' : ''}><summary>Location details${w.plan ? ' (filled in by the pin)' : ''}</summary>
  <div class="grid">
    <label class="f">Unit<select name="unit" ${dis}><option value="">Common / none</option>${units.map(u => `<option ${String(w.unit) === u ? 'selected' : ''}>${esc(u)}</option>`).join('')}</select></label>
    <label class="f">Room / area<input name="room" value="${esc(w.room)}" list="rooms" ${dis}></label>
    <label class="f">Surface<select name="surface" ${dis}><option value="">Not set</option>${opts(SURFACES, w.surface)}</select></label>
    <label class="f">Item<input name="item" value="${esc(w.item || '')}" list="items" placeholder="e.g. Kitchen unit, Vanity, Shower" ${dis}></label>
    <label class="f">Block<select name="block" ${dis}><option value="">Not set</option>${opts(blockList(), w.block)}</select></label>
    <label class="f">Level<select name="level" ${dis}><option value="">Not set</option>${opts(levelList(), w.level)}</select></label>
  </div></details>
  <div class="grid"><label class="f full">Element / product<input name="element" value="${esc(w.element)}" ${dis} placeholder="e.g. Shower tray, cladding, fire door"></label></div>
  <datalist id="items">${uniq([...S.plans.flatMap(p => (p.zones || []).filter(z => z.kind === 'item').map(z => z.name)), ...S.defects.map(d => d.item), ...(S.project.items || [])]).map(v => `<option value="${esc(v)}">`).join('')}</datalist><datalist id="rooms">${[...new Set([...S.plans.flatMap(pl => (pl.zones || []).filter(z => z.kind !== 'unit' && z.name).map(z => z.name)), ...p.rooms])].map(r => `<option>${esc(r)}</option>`).join('')}</datalist>
  <datalist id="blocks">${[...new Set(S.plans.map(x => x.block).filter(Boolean))].map(r => `<option>${esc(r)}</option>`).join('')}</datalist>
  <datalist id="levels">${[...new Set(S.plans.map(x => x.level).filter(Boolean))].map(r => `<option>${esc(r)}</option>`).join('')}</datalist>
  <h3 class="sec">Classification</h3>
  <div class="grid">
    <label class="f">Status<select name="status" ${ro || (con && can.client()) ? 'disabled' : ''}>${opts(stat, w.status)}</select></label>
    <label class="f">${esc(sevLabel(p))}<select name="severity" ${dis}>${opts(p.severities, w.severity)}</select></label>
    <label class="f">Type<select name="type" ${dis}>${opts(p.types, w.type)}</select></label>
    <label class="f">Trade<select name="trade" ${dis}>${opts(p.trades, w.trade)}</select></label>
    <label class="f">Responsible<select name="responsible" ${dis}>${opts(p.responsible, w.responsible)}</select></label>
    <label class="f">Subcontractor<input name="subcontractor" list="subL" value="${esc(w.subcontractor || '')}" ${ro ? 'disabled' : ''} placeholder="pick from the list, or type a new name to add it"><datalist id="subL">${subList().map(x => `<option>${esc(x)}</option>`).join('')}</datalist></label>
    <label class="f">Target date<input type="date" name="targetDate" value="${esc(w.targetDate)}" ${dis}></label>
    <label class="f">Source<select name="source" ${dis}>${opts(p.sources, w.source)}</select></label>
    <label class="f">Date raised<input type="date" name="dateRaised" value="${esc(w.dateRaised)}" ${dis}></label>
  </div>
  <h3 class="sec">Photos <span class="sp"></span>${!ro ? '<span class="muted small" style="text-transform:none;letter-spacing:0;font-weight:400">Tap a photo to mark it up' + (matchMedia('(pointer:fine)').matches ? ' · Ctrl+V pastes a screenshot' : '') + '</span>' : ''}</h3>
  <div class="photos" id="phs"></div>
  <h3 class="sec">Attachments</h3>
  <div class="files" id="fls">${(w.files || []).map((f, i) => `<div class="file"><a href="#" data-f="${i}">📎 ${esc(f.name)}</a><span class="muted small"> · ${esc(f.by || '')} ${esc(nzDate(dayOf(f.t)))}${f.pending ? ' · waiting to upload' : ''}</span>${!ro && (can.edit() || f.isNew) ? ` <button data-fx="${i}" class="small">✕</button>` : ''}</div>`).join('')}${!ro ? `<div class="flbtns"><button id="addfile" class="small">📎 Attach PDF or file</button>${((S.fm || {}).docs || []).length ? '<button id="findDoc" class="small">🔎 Find a project document</button>' : ''}</div>` : ''}</div>
  ${!ro ? `<div id="cmtBox"><h3 class="sec">${con && can.contractor() ? 'Your response' : 'Add a comment'}</h3><label class="f"><textarea id="cmt" style="min-height:44px" placeholder="${con && can.contractor() ? 'Your response: what was done, when, and anything the reviewer should know' : 'Add a comment (saved with your name and the time)'}"></textarea></label>${!con && can.edit() ? `<label class="f small">On behalf of (when relaying an email or a verbal response)<select id="cmtFor"><option value="">Myself</option>${peopleList().map(n => `<option>${esc(n)}</option>`).join('')}</select></label>` : ''}</div>` : ''}
  <h3 class="sec" id="hHist">History <span class="muted small" style="text-transform:none;letter-spacing:0;font-weight:400">newest first</span>${can.realAdmin() && w.id && !w.isNew ? ` <a href="#" id="hLog" class="small" style="text-transform:none;letter-spacing:0;font-weight:400" title="Every change to this item, stamped by the server with the time and the signed-in person. It cannot be edited.">Server log</a>` : ''}</h3>
  <div class="hist">${(w.history || []).slice().sort((a, b) => String(b.t || '').localeCompare(String(a.t || ''))).map(histHtml).join('') || '<div>No history yet.</div>'}</div>
  ${w.ext ? `<details class="ext"><summary>Original record (${esc(w.extRef || w.source)})</summary>${Object.entries(w.ext).filter(e => e[1]).map(([k, v]) => `<p><b>${esc(k)}:</b> ${esc(v)}</p>`).join('')}</details>` : ''}`;
  const body = $('edBody');
  if (!ro && w.unit && (!w.block || !w.level)) { const u = unitInfo(w.unit); if (u) { if (!w.block && u.block) { w.block = u.block; body.querySelector('[name=block]').value = u.block; } if (!w.level && u.level) { w.level = u.level; body.querySelector('[name=level]').value = u.level; } } }
  body.querySelector('[name=unit]').onchange = e => { const u = unitInfo(e.target.value); if (u) { if (u.block) body.querySelector('[name=block]').value = u.block; if (u.level) body.querySelector('[name=level]').value = u.level; } };
  if ($('mic')) { holdToTalk($('mic'), () => dictate($('dt'), $('mic'), aiStatus, () => { if (!navigator.onLine) queueNote($('dt').value.trim()); else if (S.local.autoAI !== false) interpret(); })); $('aiGo').onclick = interpret; }
  if ($('setPin')) $('setPin').onclick = () => { collect(); const pl = { mode: 'edit', draft: ED.d, isNew: ED.isNew }; const tgt = ED.d.plan || (S.plans.find(x => x.block === ED.d.block && x.level === ED.d.level) || {}).id || S.curPlan; closeEditor(true); showPlan(tgt); setTab('plan'); startPlacing(pl); };
  if ($('clrPin')) $('clrPin').onclick = () => { collect(); ED.d.plan = ''; ED.d.x = ED.d.y = null; ED.d.zoneHit = ''; openEditor(ED.d, ED.isNew, true); };
  if ($('genBtn')) $('genBtn').onclick = () => { collect(); ED.d.general = !ED.d.general; openEditor(ED.d, ED.isNew, true); };
  if ($('aiWaitX')) $('aiWaitX').onclick = e => { e.preventDefault(); ED.d.aiPending = false; $('aiWait').remove(); if (!ED.isNew && ED.d.id) S.store.updateDefect(S.project.id, ED.d.id, { aiPending: false }).catch(() => {}); };
  if ($('goPin')) $('goPin').onclick = () => { const d = ED.d; closeEditor(); showPlan(d.plan, d); setTab('plan'); };
  // New items are staged: 1 pin, 2 photo, 3 Gemini. The place and the picture go in first so Gemini is not guessing.
  const dict = $('edBody').querySelector('.dict');
  if (isNew && dict && S.plans.length) {
    const hs = [...$('edBody').querySelectorAll('h3.sec')], hLoc = hs.find(h => /^Location/.test(h.textContent)), hPh = hs.find(h => /^Photos/.test(h.textContent));
    const hG = document.createElement('h3'); hG.className = 'sec stg'; hG.id = 'stg3'; hG.innerHTML = '<i>3</i> Describe it <span class="muted small" style="text-transform:none;letter-spacing:0;font-weight:400">The AI fills in the form</span>';
    const lk = document.createElement('div'); lk.className = 'note small stglock'; lk.id = 'stgLock';
    const B = $('edBody'), tag = (t, k) => `<span class="rq ${k}">${t}</span>`, sub = 'style="text-transform:none;letter-spacing:0;font-weight:400"';
    const hAtt = hs.find(h => /^Attachments/.test(h.textContent)), hCls = hs.find(h => /^Classification/.test(h.textContent)), hHist = $('hHist'), tg = B.querySelector('[name=title]').closest('.grid'), elg = B.querySelector('[name=element]').closest('.grid');
    hLoc.classList.add('stg'); hLoc.id = 'stg1'; hLoc.innerHTML = '<i>1</i> Where is it ' + tag('Required', 'must');
    hPh.classList.add('stg'); hPh.id = 'stg2'; hPh.innerHTML = '<i>2</i> Photo ' + tag('Needed for the AI', 'must') + ` <span class="muted small" ${sub}>Tap a photo to mark it up</span>`;
    hG.innerHTML = '<i>3</i> Describe it ' + tag('Required', 'must') + ` <span class="muted small" ${sub}>Say it and the AI fills in the form, or type a title</span>`;
    const hRef = document.createElement('div'); hRef.className = 'subh'; hRef.innerHTML = 'Reference documents ' + tag('Optional', 'opt') + ` <span class="muted small">A drawing, specification or data sheet for quick reference</span>`;
    const hDet = document.createElement('h3'); hDet.className = 'sec stg'; hDet.innerHTML = '<i>4</i> Details ' + tag('Optional', 'opt') + ` <span class="muted small" ${sub}>Already set to the usual answers</span>`;
    const card = nodes => { const c = document.createElement('div'); c.className = 'stgcard'; nodes.forEach(n => n && c.appendChild(n)); return c; };
    const clsGrid = hCls && hCls.nextElementSibling, cards = [card([hLoc, $('locBox'), $('locMore')]), card([hPh, $('phs'), hRef, $('fls')]), card([hG, lk, dict, tg]), card([hDet, elg, clsGrid])];
    if (hCls) hCls.remove(); if (hAtt) hAtt.remove();
    if ($('cmtBox')) { const h = $('cmtBox').querySelector('h3'); if (h) h.innerHTML = 'Add a comment ' + tag('Optional', 'opt'); cards.push(card([$('cmtBox')])); }
    const first = B.firstElementChild; cards.forEach(c => B.insertBefore(c, first));
    tg.addEventListener('input', () => stageGate());
    if (hHist) { const hi = hHist.nextElementSibling; hHist.remove(); if (hi) hi.remove(); }
    ED.staged = true;
  }
  // An existing item opens as a working record: status and place, the action buttons, photos and the response box first; the form details fold away underneath.
  if (!isNew) {
    const B = $('edBody'), hs = [...B.querySelectorAll('h3.sec')], hPh = hs.find(h => /^Photos/.test(h.textContent)), hCls = hs.find(h => /^Classification/.test(h.textContent)), tg = B.querySelector('[name=title]').closest('.grid');
    const L0 = filtered(), ix = L0.findIndex(x => x.id === w.id), pinned = w.plan && w.x != null;
    const sum = document.createElement('div'); sum.className = 'sumline'; sum.innerHTML = `<div class="sumt"><div><span class="pill" style="background:${SCOL[w.status] || '#999'}">${esc(w.status)}</span> <b>${esc(w.id || '')}</b>${ix >= 0 && L0.length > 1 ? ` <span class="muted small">${ix + 1} of ${L0.length}</span>` : ''}</div><div class="suml">${esc(locText(w) || (w.general ? 'General defect' : 'No location yet'))}</div></div>${w.severity ? `<span class="tag sumsev ${isMajor(w) ? 'sev-maj' : w.severity === 'To triage' ? 'sev-tri' : ''}">${esc(w.severity)}</span>` : ''}${pinned ? '<img class="snip big" id="sumSnip" alt="Location on the plan" draggable="false">' : (!ro && !con && S.plans.length && !w.general ? '<button class="mini" id="sumSet">📍 Pin it</button>' : '')}`;
    B.insertBefore(sum, B.firstElementChild);
    const lc = document.createElement('div'); lc.innerHTML = lastNoteHtml(w); if (lc.firstChild) sum.after(lc.firstChild);
    const cn = B.querySelector(':scope > p.note.muted.small'); if (cn && /You can add photos/.test(cn.textContent)) cn.remove();
    const hAtt = hs.find(h => /^Attachments/.test(h.textContent)); if (hAtt) hAtt.textContent = 'Documents';
    [hPh, $('phs'), hAtt, $('fls')].forEach(n => n && B.insertBefore(n, tg));
    if ($('cmtBox')) $('cmtBox').hidden = true;   // comments and responses are written in the pop-up that goes with the button pressed
    // the plan cut-out now sits in the top strip; the pin buttons move into Location details
    const hLoc = hs.find(h => /^Location/.test(h.textContent)), lb = $('locBox'), lm = $('locMore'); if (hLoc) hLoc.remove();
    if (lb && lm) { const row = document.createElement('div'); row.className = 'pinrow'; ['setPin', 'clrPin', 'genBtn', 'goPin'].forEach(id => { const b = $(id); if (b && id !== 'goPin') row.appendChild(b); else if (b) b.remove(); }); lm.appendChild(row); lb.style.display = 'none'; lm.querySelector('summary').textContent = 'Location details' + (pinned ? '' : ' (not pinned)'); }
    if (pinned) snip(w, 200).then(u => { const im = $('sumSnip'); if (im && u) { im.src = u; snipWire(im, ED.d); } }).catch(() => {});
    if ($('sumSet')) $('sumSet').onclick = () => $('setPin') && $('setPin').click();
    const dc = B.querySelector('.dict'); if (dc) { const dd = document.createElement('details'); dd.className = 'ext'; dd.innerHTML = '<summary>✨ Dictate a change with AI</summary>'; B.insertBefore(dd, tg); dd.appendChild(dc); if (w.aiPending || w.transcript && !w.title) dd.open = true; }
    const hT = document.createElement('h3'); hT.className = 'sec'; hT.textContent = 'The defect'; B.insertBefore(hT, tg);
    if (hCls) { const gr = hCls.nextElementSibling, dd = document.createElement('details'); dd.className = 'ext clsd'; dd.innerHTML = `<summary>Details <span class="muted small">${esc([w.severity, w.trade, w.subcontractor || w.responsible, w.targetDate ? 'due ' + nzDate(w.targetDate) : ''].filter(Boolean).join(' · '))}</span></summary>`; B.insertBefore(dd, hCls); dd.appendChild(gr); hCls.remove(); if (!isMobile()) dd.open = true; }
  }
  drawLoc(); renderPhotos();
  $('edDel').style.display = isNew || !can.admin() ? 'none' : ''; $('edSave').style.display = ro ? 'none' : '';
  $('edCancel').textContent = ro ? 'Close' : 'Cancel';
  $('edSend').style.display = isNew ? 'none' : ''; $('edMail').style.display = isNew ? 'none' : '';
  if (!$('sheet').classList.contains('show')) Nav.open('editor', () => closeEditor());
  $('sheet').classList.add('show');
  // straight after a pin is dropped the cursor goes into the title, so typing or dictating can start at once
  if (ED.focusDesc) { ED.focusDesc = false; nextStep(); }
}
function aiStatus(m, err) { const s = $('aiSt'); if (s) { s.textContent = m || ''; s.style.color = err ? '#b00000' : ''; } if (err && m) toast(m, 5000); }
// Full-size plan window showing where a defect is, with a plain X to close.
export async function showLocation(d) {
  const p = S.plans.find(q => q.id === d.plan); if (!p || d.x == null) return toast('No pin on a plan yet');
  modal(`<div class="locwin"><div class="lochead"><b>${esc(d.id || 'New')} · ${esc(d.title || '')}</b><span class="muted small"> ${esc(locText(d))} · ${esc(p.name)}</span><button id="locX" class="x" title="Close">✕</button></div><div class="locbody"><canvas id="locBig"></canvas></div><div class="act"><button id="locZoomOut">Whole plan</button><button id="locZoomIn">Close up</button></div></div>`, true);
  let zoom = 2; const draw = async () => { const c = $('locBig'), x = c.getContext('2d'); const box = c.parentElement.getBoundingClientRect(); c.width = Math.floor(box.width); c.height = Math.floor(Math.max(300, innerHeight * 0.6));
    try { const im = await loadImage(await imgUrl(p.img)); const fit = Math.min(c.width / p.w, c.height / p.h), s = fit * zoom, cx = d.x * p.w * s, cy = d.y * p.h * s; let ox = c.width / 2 - cx, oy = c.height / 2 - cy; if (zoom === 1) { ox = (c.width - p.w * s) / 2; oy = (c.height - p.h * s) / 2; } x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(im, ox, oy, p.w * s, p.h * s); const px = ox + d.x * p.w * s, py = oy + d.y * p.h * s; x.strokeStyle = SCOL[d.status] || '#d64545'; x.lineWidth = 3; x.beginPath(); x.arc(px, py, 18, 0, 7); x.stroke(); x.fillStyle = SCOL[d.status] || '#d64545'; x.beginPath(); x.arc(px, py, 7, 0, 7); x.fill(); } catch (e) {} };
  $('locX').onclick = closeModal; $('locZoomOut').onclick = () => { zoom = 1; draw(); }; $('locZoomIn').onclick = () => { zoom = 3; draw(); }; await draw();
}
async function drawLoc() {
  const d = ED.d, c = $('locC'), x = c.getContext('2d'); const p = S.plans.find(q => q.id === d.plan);
  $('locT').innerHTML = (d.general && !d.plan ? '<b>General defect</b>' + (locText(d) ? ' · ' : '') : '') + esc(locText(d) || (d.general ? '' : 'No location yet')) + (p ? ' · ' + esc(p.name) : '') + (d.zoneHit ? `<br><span class="zonehit">Found: ${esc(d.zoneHit)}</span>` : '');
  if (!p || d.x == null) { c.style.display = 'none'; return; } c.style.display = '';
  try { const im = await loadImage(await imgUrl(p.img)); const W = c.width, H = c.height, s = 3 * W / p.w, cx = d.x * p.w * s, cy = d.y * p.h * s; x.fillStyle = '#fff'; x.fillRect(0, 0, W, H); x.drawImage(im, W / 2 - cx, H / 2 - cy, p.w * s, p.h * s); x.fillStyle = SCOL[d.status] || '#d64545'; x.beginPath(); x.arc(W / 2, H / 2, 9, 0, 7); x.fill(); x.strokeStyle = '#fff'; x.lineWidth = 2; x.stroke(); }
  catch (e) { c.style.display = 'none'; }
}
// After a step of a new defect is done, take the person to the next one: pin, then photo, then describe.
function nextStep() {
  if (!ED || !ED.isNew) return; const d = ED.d, show = id => { const n = $(id); if (n) setTimeout(() => { try { (n.closest('.stgcard') || n).scrollIntoView({ block: 'start', behavior: 'smooth' }); } catch (e) {} }, 80); };
  if (!(d.photos || []).length) { show('stg2'); if (isMobile()) setTimeout(() => { if (ED && ED.isNew && !(ED.d.photos || []).length && !document.querySelector('.phsheet')) addPhotoMenu(); }, 350); }
  else show('stg3');
}
function stageGate() {
  if (!ED || !ED.staged) return true; const d = ED.d, pin = !!((d.plan && d.x != null) || d.general), ph = (d.photos || []).length > 0, dict = $('edBody').querySelector('.dict');
  const mark = (id, ok) => { const h = $(id); if (h) h.classList.toggle('done', ok); }; mark('stg1', pin); mark('stg2', ph); mark('stg3', ['title', 'desc'].some(n => { const el = $('edBody').querySelector(`[name=${n}]`); return el && el.value.trim(); }));
  // only the pin is needed: the AI uses a photo when there is one, and works from the words alone when there is not
  if (dict) dict.classList.toggle('locked', !pin);
  const lk = $('stgLock'); if (lk) { lk.style.display = pin ? 'none' : ''; lk.textContent = '🔒 Pin it on the plan first (or mark it as a general defect). The AI then knows where it is.'; }
  return pin;
}
async function renderPhotos() {
  const w = ED.d, ro = !can.raise(); stageGate();
  wireLastPhotos($('edBody'), w);
  if ($('hLog')) $('hLog').onclick = e => { e.preventDefault(); serverLog(w.id); };
  // photos that were attached to comments in the history: tap to view, with the others of the same comment
  $('edBody').querySelectorAll('img[data-hp]').forEach(async im => { const h = (w.history || []).find(x => (x.photos || []).some(p => p.id === im.dataset.hp)); if (!h) return; const i = h.photos.findIndex(p => p.id === im.dataset.hp); peekable(im); im.src = await photoSrc(h.photos[i]); im.onclick = () => gallery(h.photos, i, (w.id || '') + ' comment by ' + (h.who || '')); });
  $('phs').innerHTML = (w.photos || []).map((p, i) => `<div class="ph"><img data-i="${i}" alt="">${!ro && (can.edit() || p.isNew || !limited(w, ED.isNew)) ? `<button data-x="${i}">✕</button>` : ''}${p.pending ? '<span class="pend">waiting</span>' : ''}${p.t && w.created && dayOf(p.t) > dayOf(w.created) ? `<span class="phnew">New ${esc(nzDate(dayOf(p.t)))}</span>` : ''}</div>`).join('') + (!ro ? '<div class="addph" id="addph">📷🖼<span>Add photo</span></div>' : '');
  $('phs').querySelectorAll('img').forEach(async im => { const p = w.photos[+im.dataset.i]; peekable(im); im.src = await photoSrc(p); im.onclick = () => ro ? gallery(w.photos, +im.dataset.i, w.id || 'New defect') : markup(im.src, data => { const old = w.photos[+im.dataset.i]; w.photos[+im.dataset.i] = { id: Math.random().toString(36).slice(2, 10), data, t: new Date().toISOString(), by: S.user.name, isNew: true, replaces: old.path || undefined }; renderPhotos(); }, (w.id || 'New defect') + ' photo ' + (+im.dataset.i + 1)); });
  $('phs').querySelectorAll('button[data-x]').forEach(b => b.onclick = async () => { if (await confirmBox('Remove this photo?', 'Remove')) { const [p] = w.photos.splice(+b.dataset.x, 1); if (p.path) (ED.removed = ED.removed || []).push(p.path); renderPhotos(); } });
  if ($('addph')) $('addph').onclick = () => addPhotoMenu($('addph'));
  if ($('addfile')) $('addfile').onclick = () => $('fAttach').click();
  $('locC').onclick = () => showLocation(ED.d); $('locC').style.cursor = 'zoom-in'; $('locC').title = 'Open the plan at this location';
  $('fls').querySelectorAll('[data-f]').forEach(a => a.onclick = async ev => { ev.preventDefault(); const f = (ED.d.files || [])[+a.dataset.f]; if (!f) return; const u = f.data || (f.url ? await imgUrl(f.url) : '') || f.link || ''; if (u) window.open(u, '_blank'); else toast('This file is still waiting to upload'); });
  if ($('findDoc')) $('findDoc').onclick = findDocDialog;
  $('fls').querySelectorAll('[data-fx]').forEach(b => b.onclick = () => { const i = +b.dataset.fx; const f = ED.d.files[i]; if (f.path && !f.isNew) (ED.removed = ED.removed || []).push(f.path); ED.d.files.splice(i, 1); openEditor(ED.d, ED.isNew, true); });
  const wf = (status, label, needComment) => async () => { collect(); const c = $('cmt') ? $('cmt').value.trim() : ''; if (needComment && !c) { toast(label + ': add a short comment first so the other side knows what happened'); $('cmt').focus(); return; } const sel = $('edBody').querySelector('[name=status]'); if (sel) { if (![...sel.options].some(o => o.value === status)) { const o = document.createElement('option'); o.textContent = status; sel.appendChild(o); } sel.value = status; } ED.d.status = status; ED.wfLabel = label; await saveEditor(); };
  if ($('wfReady')) $('wfReady').onclick = () => readyDialog(wf('Ready for review', 'Ready for inspection', true));
  if ($('wfAccept')) $('wfAccept').onclick = () => noteDialog({ title: 'Accept and close', ask: 'Closing note', ph: 'e.g. Inspected on site, work accepted', btn: 'Accept and close', go: wf('Closed', 'Accepted and closed', false) });
  if ($('wfSelf')) $('wfSelf').onclick = () => readyDialog(wf('Closed', 'Completed and closed by the contractor', true), true);
  if ($('wfReopen')) $('wfReopen').onclick = () => noteDialog({ title: 'Reopen and send back', ask: 'What still needs doing', ph: 'Say exactly what is still wrong so it is fixed first time', btn: 'Reopen and send back', warn: true, required: true, need: 'Say what still needs doing so the contractor knows.', go: wf('Open', 'Reopened and sent back', true) });
  if ($('wfDisp')) $('wfDisp').onclick = () => noteDialog({ title: 'Dispute this item', ask: 'Why it is disputed', ph: 'e.g. Built to the approved drawing A-201 Rev C, so not a defect. Or: damage by others after handover.', btn: 'Send the dispute', warn: true, required: true, need: 'Give the reason so the project team can decide.', go: wf('Disputed', 'Disputed', true) });
  if ($('wfDAgree')) $('wfDAgree').onclick = () => noteDialog({ title: 'Agree with the dispute and close', ask: 'Decision', ph: 'e.g. Agreed: built to the approved drawing. No further work.', btn: 'Agree and close', required: true, need: 'Record the decision.', go: wf('Closed', 'Dispute agreed and closed', true) });
  if ($('wfProg')) $('wfProg').onclick = () => noteDialog({ title: 'Mark in progress', ask: 'Note', ph: 'e.g. Painter booked for Tuesday', btn: 'Mark in progress', go: wf('In progress', 'In progress', false) });
  if ($('wfCmt')) $('wfCmt').onclick = () => noteDialog({ title: limited(ED.d) && can.contractor() ? 'Add a response' : 'Add a comment', ask: limited(ED.d) && can.contractor() ? 'Your response' : 'Comment', ph: 'Saved with your name and the time', btn: 'Save comment', required: true, go: saveEditor });
  if ($('edTyp')) $('edTyp').onclick = ev => { ev.preventDefault(); typicalPicker(); };
  requestAnimationFrame(() => { Nav.refit($('edBody')); if (ED && !ED.isNew) ED.snap = edSnap(); if (ED) ED.snap0 = edSnap(); });
}
// Marking an item ready for inspection: prompt for a photo of the fix (optional) and a short note that can be spoken and tidied by Gemini.
// A file dropped onto a defect is filed in the project's Documents and attached to the defect as a reference, so there is
// one copy, found by document search, the handover pack and AI reading. A file already in Documents (the same name and
// size) is not stored again: the defect is linked to the copy that is there. Photos stay with the defect. When Documents
// cannot be reached (no signal, or this person may not add documents), the file is kept with the defect as before.
export async function filesToLibrary(pid, d) {
  const F = S.fm || {}, files = d.files || [];
  if (!Array.isArray(F.docs) || !(can.edit() || can.contractor() || (can.client && can.client()))) return files;
  const key = (n, z) => String(n || '').trim().toLowerCase() + '|' + z, out = []; let added = 0, linked = 0;
  for (const f of files) {
    if (!f.data || f.docId || /^image\//.test(f.mime || '')) { out.push(f); continue; }
    try {
      const blob = dataUrlToBlob(f.data), k = key(f.name, blob.size);
      const r = (F.rdocs || []).find(x => key(x.fileName, x.size) === k), have = r || F.docs.find(x => key(x.fileName, x.size) === k);
      const ref = x => ({ id: f.id, name: 'Ref: ' + (x.title || x.fileName), mime: x.mime || f.mime || '', url: r ? '' : (x.url || ''), link: x.link || '', docId: x.id, t: f.t, by: f.by });
      if (have && [...out, ...files].some(x => x !== f && x.docId === have.id)) { linked++; continue; }   // already attached to this defect
      if (have) { out.push(ref(have)); linked++; if (!r && !(have.defectIds || []).includes(d.id)) S.store.patchItem(pid, 'docs', have.id, { defectIds: [...(have.defectIds || []), d.id] }).catch(() => {}); continue; }
      const id = uid(), path = `projects/${pid}/docs/${id}/${safeName(f.name)}`, url = await S.store.putFile(path, blob), c = FM.classifyName(f.name);
      const o = { id, title: f.name.replace(/\.[^.]+$/, ''), type: c.type, system: c.system || '', party: c.party || '', assetIds: [], url, path, fileName: f.name, size: blob.size, mime: f.mime || '', audience: 'FM', created: new Date().toISOString(), createdBy: S.user.email || S.user.name, defectIds: [d.id], notes: 'Added from defect ' + d.id };
      await S.store.saveItem(pid, 'docs', o); F.docs.push(o); out.push(ref(o)); added++;
    } catch (e) { console.warn('file to Documents', f.name, e); out.push(f); }
  }
  if (added || linked) setTimeout(() => toast([added ? `${added} file${added === 1 ? '' : 's'} added to Documents` : '', linked ? `${linked} already in Documents: linked, not stored again` : ''].filter(Boolean).join('. '), 5000), 900);
  return out;
}
// Reference a document that is already in the project's Documents (drawings, specifications, manuals) without uploading it again.
function findDocDialog() {
  const docs = ((S.fm || {}).docs || []).filter(x => x.url || x.link);
  modal(`<h2>Find a project document</h2><p class="note">Search the project's Documents and attach one as a reference. It is linked, not copied.</p><input type="search" id="fdQ" placeholder="Type a few words, e.g. window flashing detail" autocomplete="off"><div id="fdR" class="fdres"></div><div class="act"><button id="fdX">Close</button></div>`, true);
  const draw = () => { const q = $('fdQ').value.trim(), L = docs.filter(x => !q || Search.hit(q, x, [x.title, x.fileName, x.type, x.system, x.party, x.notes].join(' '))).slice(0, 40);
    $('fdR').innerHTML = L.length ? L.map(x => `<button data-d="${esc(x.id)}"><b>${esc(x.title || x.fileName || 'Document')}</b><small>${esc([x.type, x.system].filter(Boolean).join(' · '))}</small></button>`).join('') : '<p class="note">Nothing matches. Try fewer words, or attach the file from your phone instead.</p>';
    $('fdR').querySelectorAll('[data-d]').forEach(b => b.onclick = () => { const x = docs.find(y => y.id === b.dataset.d); if (!x) return; collect(); (ED.d.files = ED.d.files || []).push({ id: uid(), name: 'Ref: ' + (x.title || x.fileName), mime: x.mime || '', url: x.url || '', link: x.link || '', docId: x.id, t: new Date().toISOString(), by: S.user.name, isNew: true }); closeModal(); openEditor(ED.d, ED.isNew, true); toast('Reference attached'); }); };
  $('fdQ').oninput = draw; $('fdX').onclick = closeModal; draw(); setTimeout(() => $('fdQ') && $('fdQ').focus(), 60);
}
function readyDialog(go, close) {
  collect(); const d = ED.d, pre = '', shots = [], docs = [];
  modal(`<h2>${close ? 'Complete and close' : 'Ready for inspection'}</h2>${close ? '<p class="note">This item is on your own register, so you can close it yourself. A photo and a short note are the record that it was done.</p>' : ''}<p class="note"><b>${esc(d.id)}</b> · ${esc(d.title || d.element || '')}</p>${lastNoteHtml(d, 'Last comment', true)}
    <div class="rdsec">Proof of the fix</div>
    <div class="rd3"><button id="rdCam">📷<span>Take a photo</span></button><button id="rdGal">🖼<span>From gallery</span></button><button id="rdDoc">📎<span>File or PDF</span></button></div><div id="rdPh" class="rdph"></div><div id="rdFl" class="rdfl"></div>
    <input type="file" id="rdFile" accept="image/*" capture="environment" hidden><input type="file" id="rdFile2" accept="image/*" multiple hidden><input type="file" id="rdFile3" multiple hidden>
    <div class="rdsec">What was done</div>
    <div class="rdgem"><button class="mic" id="rdMic" title="Hold to talk to the AI">🎤</button><div><b>✨ Tell the AI</b><span class="note" id="rdSt">Hold the microphone and say what was fixed. Let go and the AI writes it up for you.</span></div></div>
    <label class="f"><span class="rdor">or write it yourself</span><textarea id="rdTxt" rows="3" placeholder="Type what was done. It is saved exactly as you write it.">${esc(pre)}</textarea></label>
    <div class="rdtidy"><button id="rdTidy">✨ Tidy my writing with AI (optional)</button></div>
    <div class="act"><button id="rdX">Cancel</button><button class="go" id="rdGo">${close ? 'Close this item' : 'Mark ready for inspection'}</button></div>`);
  const st = (t, bad) => { $('rdSt').textContent = t; $('rdSt').style.color = bad ? '#a32222' : ''; };
  const draw = () => { $('rdPh').innerHTML = shots.map((p, i) => `<div class="ph"><img src="${p.data}" alt=""><button data-x="${i}">✕</button></div>`).join(''); $('rdPh').querySelectorAll('[data-x]').forEach(b => b.onclick = () => { shots.splice(+b.dataset.x, 1); draw(); }); $('rdFl').innerHTML = docs.map((f, i) => `<div class="file">📎 ${esc(f.name)} <button data-fxx="${i}" class="small">✕</button></div>`).join(''); $('rdFl').querySelectorAll('[data-fxx]').forEach(b => b.onclick = () => { docs.splice(+b.dataset.fxx, 1); draw(); }); };
  const add = async e => { const fs = [...e.target.files]; e.target.value = ''; for (const f of fs) { try { shots.push(await newPhoto(f)); } catch (x) { toast('Could not read that photo'); } } draw(); };
  $('rdCam').onclick = () => $('rdFile').click(); $('rdGal').onclick = () => $('rdFile2').click(); $('rdDoc').onclick = () => $('rdFile3').click(); $('rdFile').onchange = add; $('rdFile2').onchange = add;
  // files from the picker or dropped on the dialog both go into the proof of the fix (dnd.js routes a drop here while this dialog is open)
  const addProof = async fs => { for (const f of fs) { if (f.type.startsWith('image/') || /\.(jpe?g|png|heic|webp)$/i.test(f.name)) { try { shots.push(await newPhoto(f)); } catch (x) { toast('Could not read that photo'); } continue; } if (f.size > 19 * 1024 * 1024) { toast(f.name + ' is over 19 MB'); continue; } const data = await new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(f); }); docs.push({ id: uid(), name: f.name, mime: f.type || 'application/octet-stream', data, t: new Date().toISOString(), by: S.user.name, isNew: true }); } if ($('rdFl')) { draw(); if (fs.length) toast(fs.length + ' file' + (fs.length > 1 ? 's' : '') + ' added to the proof of the fix'); } };
  window.rdReadyDrop = addProof;
  $('rdFile3').onchange = e => { const fs = [...e.target.files]; e.target.value = ''; addProof(fs); };
  const tidy = async () => { stopDictation(); const raw = $('rdTxt').value.trim(); if (!raw) return st('Say or write what was done first.', true); if (!navigator.onLine) return st('No signal: your words are kept as they are.'); st('Tidying up…');
    try { const out = await aiCall(`A contractor on a building site is reporting that a defect has been fixed and is ready for inspection. Rewrite their spoken note as one to three short, clear, professional sentences in New Zealand English, past tense, no em dashes. Keep every fact they gave (what was done, where, when, by whom, product names). Do not add anything they did not say and do not claim the work complies.\nDEFECT: ${d.title || ''}. ${d.desc || ''}\nSPOKEN NOTE: ${raw}\nReturn JSON only: {"text":"..."}`); let t = ''; try { t = JSON.parse(out).text || ''; } catch (e) { t = String(out || '').trim(); } if (t && $('rdTxt')) { $('rdTxt').value = t.replace(/\s*—\s*/g, ', '); st('The AI has written it up below. Check it reads right, then mark ready.'); } else st('Kept as you said it.'); }
    catch (e) { st(e.message === 'nokey' ? 'The AI is not set up on this device, so your words are kept as they are.' : 'Could not tidy it (' + friendly(e) + '). Your words are kept.', true); } };
  holdToTalk($('rdMic'), () => dictate($('rdTxt'), $('rdMic'), st, () => { if ($('rdTxt') && $('rdTxt').value.trim()) tidy(); }));
  $('rdTidy').onclick = tidy;
  $('rdX').onclick = () => { stopDictation(); closeModal(); };
  $('rdGo').onclick = async () => { stopDictation(); const txt = $('rdTxt').value.trim(); if (!txt && !shots.length && !docs.length) return st('Add a photo, a file or a short note so the inspector knows what was done.', true);
    d.photos = (d.photos || []).concat(shots); d.files = (d.files || []).concat(docs); if ($('cmt')) $('cmt').value = txt || [shots.length ? `Photo${shots.length === 1 ? '' : 's'}` : '', docs.length ? `file${docs.length === 1 ? '' : 's'}` : ''].filter(Boolean).join(' and ').replace(/^f/, 'F') + ' of the completed work attached.'; closeModal(); await go(); };
}
// A contractor can raise items and edit the ones they raised. On items raised by someone else they respond, add photos and move the status only.
// contractors, clients and inspectors make a limited set of changes to items other people raised
export const limited = (d, isNew) => partRole() && !isNew && !(d && d.createdBy && d.createdBy === S.user.email);
function collect() { const b = $('edBody'); FIELDS.forEach(f => { const el = b.querySelector(`[name=${f}]`); if (el) ED.d[f] = el.value; }); if ($('dt')) ED.d.transcript = $('dt').value; return ED.d; }
// Close, Cancel and Escape ask before throwing away unsaved changes. A click outside the editor does nothing.
async function tryCloseEditor() { if (ED && ED.snap0 && ED.snap0 !== edSnap() && !(await askDiscard('Your changes to this item have not been saved.'))) return; closeEditor(); }
// Background save chips, bottom left: one per item being saved. Green tick when done, red if it failed (tap to dismiss).
export function bgSave(label) {
  let box = document.getElementById('bgSaves'); if (!box) { box = document.createElement('div'); box.id = 'bgSaves'; document.body.appendChild(box); }
  const c = document.createElement('div'); c.className = 'bgs'; c.textContent = '⏳ Saving ' + label + (navigator.onLine ? '…' : ' on this phone…'); box.appendChild(c);
  return { done: id => { c.className = 'bgs ok'; c.textContent = '✓ ' + (id || label) + (navigator.onLine ? ' saved' : ' saved on this phone, will sync'); setTimeout(() => c.remove(), 3500); },
    fail: m => { c.className = 'bgs bad'; c.textContent = '⚠ ' + label + ' not saved: ' + m + ' (tap to dismiss)'; c.onclick = () => c.remove(); } };
}
function closeEditor(keep) { stopDictation(); $('sheet').classList.remove('show'); if (!keep) ED = null; Nav.closed('editor'); }
// Next reference number from what this device knows (used when the server cannot be reached in time).
export function localNextRef() { const pre = (S.project.idPrefix || 'D') + '-'; let m = S.project.seq || 0; S.defects.forEach(d => { if (d.id.startsWith(pre)) { const n = parseInt(d.id.slice(pre.length), 10); if (n > m) m = n; } }); return m + 1; }
// The project's subcontractor list (from the contractor's register, plus any added since) and any names already used on items.
export const subList = () => [...new Set([...(S.project.subcontractors || []), ...S.defects.map(x => x.subcontractor).filter(Boolean)])].sort((a, b) => a.localeCompare(b));
export async function addSubs(names) { const cur = S.project.subcontractors || [], low = new Set(cur.map(x => x.toLowerCase())), add = [...new Set(names.flatMap(n => String(n || '').split('/')).map(n => n.trim()).filter(n => n && !/^contractor$/i.test(n)))].filter(n => !low.has(n.toLowerCase())); if (!add.length) return 0; const list = [...cur, ...add].sort((a, b) => a.localeCompare(b)); await S.store.updateProject(S.project.id, { subcontractors: list }); S.project.subcontractors = list; return add.length; }
async function saveEditor() {
  const d = collect(); const who = ($('cmtFor') && $('cmtFor').value) ? S.user.name + ' on behalf of ' + $('cmtFor').value : S.user.name, t = new Date().toISOString(), pid = S.project.id, newH = [];
  if (!d.title && !d.desc) { toast('Add a title or description first'); return; }
  if (ED.isNew && S.plans.length && !d.plan && !d.general) { const n = $('locNeed'); if (n) n.style.display = ''; const bx = $('locBox'); if (bx) { bx.classList.add('need'); bx.scrollIntoView({ block: 'center', behavior: 'smooth' }); } toast('Pin it on the plan first, or mark it as a general defect', 5000); return; }
  if (!d.title) d.title = d.desc.split(/[.,;]/)[0].slice(0, 70);
  if (ED.isNew && d.source) { S.local.srcBy = { ...(S.local.srcBy || {}), [S.project.id]: d.source }; saveLocal(); }   // the next new item starts with the same source
  if (d.subcontractor) { d.subcontractor = d.subcontractor.trim(); addSubs([d.subcontractor]).catch(e => console.warn('subcontractor list', e)); }
  // Save in the background: the editor closes straight away so the next item can be opened, and a chip shows the save until it is done.
  // Changing how an item is classified (category, type, source, trade or element) needs a reason, kept in the history with the change.
  if (!ED.isNew && !limited(ED.d)) { const o0 = S.defects.find(x => x.id === ED.d.id) || ED.d, CL = { severity: 'category', type: 'type', source: 'raised by', trade: 'trade', element: 'element' };
    const moved = Object.keys(CL).filter(k => (o0[k] ?? '') !== (d[k] ?? '')); const c0 = $('cmt') ? $('cmt').value.trim() : '';
    if (moved.length && !c0) { const bx = $('cmt'); if (bx) { bx.scrollIntoView({ block: 'center', behavior: 'smooth' }); bx.focus(); bx.placeholder = 'Say why the ' + moved.map(k => CL[k]).join(' and ') + ' changed'; bx.classList.add('need'); } toast('Add a comment saying why you changed the ' + moved.map(k => CL[k]).join(' and ') + '. It is kept in the history.', 6000); return; } }
  const cm = $('cmt') ? $('cmt').value.trim() : '', E = ED; const b = bgSave(E.isNew ? 'new item' : d.id);
  // Work through the list: once saved, the next item in the current list opens straight away (switch off in the editor header)
  let nx = null; if (!E.isNew && autoNext()) { const L = filtered(), i = L.findIndex(x => x.id === E.d.id); nx = i > -1 ? (L[i + 1] || L[i - 1]) : null; }
  closeEditor(); if (nx) setTimeout(() => { const n = S.defects.find(x => x.id === nx.id) || nx; goItem(n); toast('Saved ' + E.d.id + '. Now on ' + n.id, 2500); }, 60);
  try {
    if (E.isNew) { d.id = await S.store.nextRef(pid, S.project.idPrefix, localNextRef); for (let k = 0; k < 50 && S.defects.some(x => x.id === d.id); k++) d.id = await S.store.nextRef(pid, S.project.idPrefix, localNextRef); }
    d.photos = await uploadPhotos(pid, d.id, d.photos || []);
    // Comment photos: uploaded now and kept on the comment. Any that could not upload (no coverage) fall back to the item's photos so they are not lost.
    const cup = await uploadPhotos(pid, d.id, E.cmPhotos || []); d.photos.push(...cup.filter(p => p.pending)); const cmPh = cup.filter(p => !p.pending).map(p => ({ id: p.id, path: p.path, url: p.url, t: p.t, by: p.by, ...((E.cmPhotos.find(q => q.id === p.id) || {}).name ? { name: E.cmPhotos.find(q => q.id === p.id).name } : {}) })); E.cmPhotos = [];
    d.files = await uploadFiles(pid, d.id, await filesToLibrary(pid, d));
    (E.removed || []).forEach(p => S.store.deleteFile(p));
    const clean = o => { const c = { ...o }; delete c.isNew; delete c.zoneHit; c.photos = (c.photos || []).map(p => { const q = { ...p }; delete q.data; delete q.isNew; return q; }); c.files = (c.files || []).map(p => { const q = { ...p }; delete q.data; delete q.isNew; return q; }); return c; };
    if (E.isNew) {
      newH.push({ t, who, txt: 'Raised (' + d.source + '). Status ' + d.status + '.' }); if (cm) newH.push({ t, who, txt: cm, ...(cmPh.length ? { photos: cmPh } : {}) });
      if (d.aiPending) newH.push({ t, who, txt: 'Site note recorded out of coverage; waiting for the AI.' });
      const rec = clean({ ...d, created: t, createdBy: S.user.email, updated: t, updatedBy: S.user.email, history: newH });
      await S.store.createDefect(pid, rec);
    } else {
      const o = E.orig || {}, patch = {}, ch = [];
      const lim = limited(o); const keys = lim ? (can.client() ? [] : can.inspector() ? ['status'] : ['status', 'subcontractor', ...(selfClose(o) ? ['title', 'desc'] : [])]) : [...FIELDS, 'plan', 'x', 'y', 'plan2', 'x2', 'y2', 'transcript', 'aiPending', 'autoLoc', 'general'];
      if (E.wfLabel) { ch.push(E.wfLabel.toLowerCase()); }
      if (o.aiReview && !lim) { patch.aiReview = false; ch.push('checked'); }
      keys.forEach(k => { if ((o[k] ?? '') !== (d[k] ?? '')) patch[k] = d[k] ?? null; });
      const LBL = { severity: 'category', source: 'raised by', dateRaised: 'date raised' }; ['status', 'severity', 'type', 'source', 'trade', 'element', 'responsible', 'subcontractor', 'targetDate', 'block', 'level', 'unit', 'room', 'surface', 'item', 'dateRaised', 'title'].forEach(k => { if (k in patch) ch.push(k === 'targetDate' ? 'target date ' + (nzDate(d[k]) || 'cleared') : k === 'dateRaised' ? 'date raised ' + (nzDate(o[k]) || '-') + ' → ' + (nzDate(d[k]) || '-') : (LBL[k] || k) + ' ' + (o[k] || '-') + ' → ' + (d[k] || '-')); });
      if ('plan' in patch || 'x' in patch) ch.push('pin ' + (d.plan ? 'moved' : 'removed'));
      const ph = clean(d).photos; if (JSON.stringify(ph) !== JSON.stringify(o.photos || [])) { patch.photos = ph; ch.push('photos ' + (o.photos || []).length + ' → ' + ph.length); }
      const fl = clean(d).files; if (JSON.stringify(fl) !== JSON.stringify(o.files || [])) { patch.files = fl; ch.push('attachments ' + (o.files || []).length + ' → ' + fl.length); }
      if (E.wfLabel) { newH.push({ t, who, txt: E.wfLabel + (cm ? ': ' + cm : '.'), ...(cmPh.length ? { photos: cmPh } : {}) }); const rest = ch.filter(x => x !== E.wfLabel.toLowerCase() && !/^status /.test(x)); if (rest.length) newH.push({ t, who, txt: 'Changed ' + rest.join('; ') + '.' }); }
      else { if (ch.length) newH.push({ t, who, txt: 'Changed ' + ch.join('; ') + '.' }); if (cm) newH.push({ t, who, txt: cm, ...(cmPh.length ? { photos: cmPh } : {}) }); }
      if ('status' in patch && newH.length && o.status) newH[0].st = [o.status, d.status];
      // the wording of the description and action is kept, before and after, so nothing changes without a trace
      [['desc', 'Description edited.'], ['action', 'Action required edited.']].forEach(([k, l]) => { if (k in patch) newH.push({ t, who, txt: l, was: String(o[k] || ''), now: String(d[k] || '') }); });
      if (!Object.keys(patch).length && !newH.length) { b.done(); return; }
      patch.updated = t; patch.updatedBy = S.user.email;
      await S.store.updateDefect(pid, d.id, patch, newH);
    }
    S.sel = d.id; b.done(d.id); netbar();
    if (E.isNew) setTimeout(() => Mail.offerEmail(d.id, mailCtx(d)), 400);   // a quiet offer to email it; ignored, it goes away
  } catch (e) { console.error(e); b.fail(friendly(e)); }
}
export async function deleteDefect() {
  if (!ED || ED.isNew) return; if (!(await confirmBox(`Delete ${ED.d.id}? This cannot be undone.`, 'Delete'))) return;
  try { const id = ED.d.id; await S.store.deleteDefect(S.project.id, id); (ED.d.photos || []).forEach(p => p.path && S.store.deleteFile(p.path)); closeEditor();
    // if it was the latest number, hand the number back so the next defect takes it (builders see no gap)
    const pre = (S.project.idPrefix || 'D') + '-', n = id.startsWith(pre) ? parseInt(id.slice(pre.length), 10) : NaN; let msg = 'Deleted';
    if (!isNaN(n)) { let hi = 0; S.defects.forEach(d => { if (d.id !== id && d.id.startsWith(pre)) { const k = parseInt(d.id.slice(pre.length), 10); if (!isNaN(k) && k > hi) hi = k; } }); if (n > hi) { if (S.store.releaseRef) await S.store.releaseRef(S.project.id, n, hi); S.project.seq = Math.min(S.project.seq || 0, hi); msg = `Deleted. The next defect will be ${pre}${String(hi + 1).padStart(3, '0')}.`; } }
    toast(msg, 4000); } catch (e) { toast('Could not delete: ' + friendly(e)); }
}
export const edSnap = () => JSON.stringify([FIELDS.map(f => { const el = $('edBody').querySelector(`[name=${f}]`); return el ? el.value : ''; }), (ED.d.photos || []).map(p => p.id || p.path), ED.d.plan, ED.d.x, ED.d.y]);
// Same as tapping the item in the list: plan moves to its pin, list highlights and scrolls to it, editor opens
function goItem(d) { S.sel = d.id; if (d.plan && !isMobile()) showPlan(d.plan, d); render(); openEditor(d); requestAnimationFrame(() => { const c = $('list').querySelector(`.card[data-id="${CSS.escape(d.id)}"]`); if (c) c.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }); }
const autoNext = () => { try { return localStorage.getItem('autoNext') !== '0'; } catch (e) { return true; } };
// Keyboard: Alt+Right / Alt+Left (or Page Down / Page Up outside a text box) moves through the list; Ctrl+Enter saves
document.addEventListener('keydown', e => { if (!ED || ED.isNew || document.querySelector('.modal.show, .mpop')) return; const typing = /INPUT|TEXTAREA|SELECT/.test((e.target.tagName || '')) || e.target.isContentEditable;
  if ((e.altKey && e.key === 'ArrowRight') || (!typing && e.key === 'PageDown')) { e.preventDefault(); step(1); }
  else if ((e.altKey && e.key === 'ArrowLeft') || (!typing && e.key === 'PageUp')) { e.preventDefault(); step(-1); }
  else if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); saveEditor(); } });
async function step(dir) {
  if (!ED || ED.isNew) return; const L = filtered(); const i = L.findIndex(x => x.id === ED.d.id); const n = L[i + dir];
  if (!n) { toast(dir > 0 ? 'That is the last item in this list' : 'That is the first item in this list'); return; }
  if (ED.snap && ED.snap !== edSnap() && !(await confirmBox('Leave this item without saving your changes?', 'Leave'))) return;
  const b = $('edBody'); b.classList.add(dir > 0 ? 'outl' : 'outr'); setTimeout(() => { b.classList.remove('outl', 'outr'); goItem(n); b.classList.add(dir > 0 ? 'inr' : 'inl'); setTimeout(() => b.classList.remove('inr', 'inl'), 220); }, 110);
}
// Swipe left or right on a record to move through the items in the current list.
function swipeWire(el) {
  let sx = 0, sy = 0, ok = false;
  el.addEventListener('touchstart', e => { const t = e.target; ok = e.touches.length === 1 && !t.closest('canvas, .mic, select') && t !== document.activeElement && !(document.querySelector('.peek')); sx = e.touches[0].clientX; sy = e.touches[0].clientY; }, { passive: true });
  el.addEventListener('touchend', e => { if (!ok || !ED || ED.isNew || document.querySelector('.peek')) return; const t = e.changedTouches[0], dx = t.clientX - sx, dy = t.clientY - sy; if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 2.2) step(dx < 0 ? 1 : -1); }, { passive: true });
}

/* ---- Gemini ---- */
export const AIMAP = { title: 'title', description: 'desc', action: 'action', unit: 'unit', room: 'room', surface: 'surface', item: 'item', block: 'block', level: 'level', element: 'element', type: 'type', severity: 'severity', trade: 'trade', responsible: 'responsible', status: 'status', targetDate: 'targetDate' };
// Ask Gemini to turn a spoken note into defect records. If a description comes back as the speaker's own words, ask once more for a proper rewrite.
export async function aiDefects(text, cur, photo) {
  const ask = async strict => { const raw = await aiCall(aiPrompt(text, cur, strict), photo); let o; try { o = JSON.parse(String(raw).replace(/^```(?:json)?\s*|\s*```$/g, '')); } catch (e) { throw new Error('The AI sent back something I could not read. Try again.'); } return { o, list: Array.isArray(o) ? o : (o.defects || [o]) }; };
  let r = await ask(false);
  if (r.list.some(x => tooVerbatim(text, x.description))) { try { const r2 = await ask(true); if (r2.list.length) r = r2; } catch (e) { console.warn('rewrite', e); } }
  return r;
}
async function interpret() {
  if (!stageGate()) { toast('Pin it first (or mark it as a general defect), then the AI can fill in the form', 4500); return; }
  const text = $('dt').value.trim(); if (!text) { toast('Say or type the defect first'); return; }
  const cur = collect(); const btn = $('aiGo'); btn.disabled = true; aiStatus('Asking the AI…'); $('aiNote').classList.remove('show');
  try {
    const ph = $('aiPh').checked && cur.photos[0] ? await photoSrc(cur.photos[0]) : null;
    const { o, list } = await aiDefects(text, cur, ph && ph.startsWith('data:') ? ph : null);
    if (!list.length) throw new Error('The AI did not find a defect in that note.');
    applyAI(list[0]); if (ED.d.aiPending) { ED.d.aiPending = false; const n = $('aiWait'); if (n) n.remove(); }
    const extra = list.slice(1), qs = (o.questions || []).filter(Boolean); let h = '';
    if (qs.length) h += '<b>Check:</b> ' + qs.map(esc).join(' · ');
    if (extra.length) h += (h ? '<br>' : '') + `<b>${extra.length} more defect${extra.length > 1 ? 's' : ''} heard:</b> ` + extra.map(x => esc(x.title)).join(' · ') + `<br><button id="aiMore">Add ${extra.length > 1 ? 'them' : 'it'} as separate defect${extra.length > 1 ? 's' : ''}</button>`;
    if (h) { $('aiNote').innerHTML = h; $('aiNote').classList.add('show'); if ($('aiMore')) $('aiMore').onclick = () => addExtra(extra); }
    $('dt').value = ''; $('dt').dispatchEvent(new Event('input')); aiStatus('Filled in. Check and save.' + (aiCall.note ? ' ' + aiCall.note : ''));
  } catch (e) {
    if (e.message === 'nokey') { aiStatus(''); Admin.aiSettings('Set up the AI to use the interpreter.'); }
    else if (!navigator.onLine || e.message === 'offline') queueNote(text);
    else { aiStatus(e.message + ' Your words are still in the box: tap "Interpret with AI" to try again.', true); $('aiNote').innerHTML = 'The AI did not answer, so nothing has been filled in. <button id="aiLater">Keep it as a spoken note for the AI to write up later</button>'; $('aiNote').classList.add('show'); $('aiLater').onclick = () => { $('aiNote').classList.remove('show'); queueNote(text); }; }
  }
  finally { btn.disabled = false; }
}
// No coverage: keep the note on the record; Gemini fills the form in when the phone is back in service.
function queueNote(text) {
  const d = ED.d; d.aiPending = true; d.transcript = text;
  if (!d.title) { const el = $('edBody').querySelector('[name=title]'); el.value = d.title = 'Site note: ' + text.replace(/\s+/g, ' ').slice(0, 60); }
  const m = /\bunit\s*(?:number\s*)?(\d{1,3})\b/i.exec(text); const b = $('edBody');
  if (m && !d.unit && unitList(S.project).includes(m[1])) { const el = b.querySelector('[name=unit]'); if (el) { el.value = m[1]; el.dispatchEvent(new Event('change')); } d.unit = m[1]; collect(); if (!d.plan) { const z = findZone(d.unit, ''); if (z) { applyZone(d, z.x, z.y, z.plan.id); d.zoneHit = 'Pinned at the centre of Unit ' + d.unit + ' (move it if needed)'; drawLoc(); } } }
  aiStatus('No coverage. Your words are kept with the item as a spoken note; the AI will write the description when you are back in service, then it will show under "To check".');
}
let aiBusy = false;
export async function processPendingAI() {
  if (aiBusy || !navigator.onLine || !S.project || !can.raise()) return;
  const todo = S.defects.filter(d => d.aiPending && d.transcript && !limited(d)); if (!todo.length) return;
  aiBusy = true; const pid = S.project.id;
  try {
    for (const d of todo) {
      if (!S.project || S.project.id !== pid) break;
      let o; try { o = (await aiDefects(d.transcript, d)).o; } catch (e) { if (!navigator.onLine || /offline|Could not reach|Failed to fetch|network|helper/i.test(e.message)) break; console.warn('pending AI', d.id, e); continue; }
      const list = Array.isArray(o) ? o : (o.defects || [o]); if (!list.length) continue;
      const t = new Date().toISOString(), x = list[0], patch = { aiPending: false, aiReview: true, updated: t, updatedBy: S.user.email };
      Object.entries(AIMAP).forEach(([k, f]) => { if (x[k] != null && x[k] !== '') patch[f] = String(x[k]).replace(/—/g, ', '); });
      if (/^Site note: /.test(d.title) && !patch.title) patch.title = d.title.replace(/^Site note: /, '');
      const nd = { ...d, ...patch };
      if (nd.unit) { const u = unitInfo(nd.unit); if (u) { if (!x.block && u.block) patch.block = u.block; if (!x.level && u.level) patch.level = u.level; } }
      if (!d.plan) { const z = findZone(nd.unit, nd.room); if (z) { const tmp = {}; applyZone(tmp, z.x, z.y, z.plan.id); patch.plan = tmp.plan; patch.x = tmp.x; patch.y = tmp.y; patch.block = tmp.block || patch.block || d.block; patch.level = tmp.level || patch.level || d.level; patch.unit = tmp.unit || patch.unit || d.unit; patch.room = tmp.room || patch.room || d.room; } }
      const qs = (o.questions || []).filter(Boolean);
      await S.store.updateDefect(pid, d.id, patch, [{ t, who: 'AI', txt: 'Filled in from the site note recorded out of coverage. Please check.' + (qs.length ? ' Check: ' + qs.join(' · ') : '') }]);
      if (list.length > 1) await createFromAI(list.slice(1), nd, 'Raised from the same site note as ' + d.id + ' (recorded out of coverage). Please check.', true);
    }
  } finally { aiBusy = false; }
}
function applyAI(x) {
  const b = $('edBody');
  Object.entries(AIMAP).forEach(([k, f]) => { let v = x[k]; if (v == null || v === '') return; v = String(v).replace(/—/g, ', '); const el = b.querySelector(`[name=${f}]`); if (!el) return;
    if (el.tagName === 'SELECT' && ![...el.options].some(o => o.value === v)) { const o = document.createElement('option'); o.textContent = v; el.appendChild(o); }
    el.value = v; el.classList.remove('aifill'); void el.offsetWidth; el.classList.add('aifill'); });
  Nav.refit($('edBody'));
  collect(); const d = ED.d;
  if (d.unit) { const u = unitInfo(d.unit); if (u) { if (!x.block && u.block) d.block = b.querySelector('[name=block]').value = u.block; if (!x.level && u.level) d.level = b.querySelector('[name=level]').value = u.level; } }
  if (!d.plan) { const z = (d.item && findZone(d.unit, d.room, d.item, { strict: true })) || (d.room && findZone(d.unit, d.room, '', { strict: true })); if (z) { applyZone(d, z.x, z.y, z.plan.id); d.zoneHit = 'Pinned in ' + d.zoneHit + ' (move it if needed)'; } else { const keep = { unit: d.unit, room: d.room, item: d.item }; const note = Placer.place(d, { pinPatch, elevSpot }, { rules: S.project.placeRules }); if (note) { d.unit = keep.unit || d.unit; if (keep.room) d.room = keep.room; if (keep.item) d.item = keep.item; d.zoneHit = (d.zoneHit || note) + ' (move it if needed)'; } } }
  drawLoc();
}
async function addExtra(extra) { const made = await createFromAI(extra, collect(), 'Raised from the same dictation as the item being edited.'); $('aiNote').innerHTML = 'Added ' + made.join(', ') + '.'; }
export async function createFromAI(extra, base, why, review) {
  const t = new Date().toISOString(), made = [];
  for (const x of extra) {
    const d = await newDefect(); Object.entries(AIMAP).forEach(([k, f]) => { if (x[k]) d[f] = String(x[k]).replace(/—/g, ', '); });
    ['unit', 'room', 'block', 'level'].forEach(k => { if (!x[k]) d[k] = base[k]; }); d.source = base.source; d.dateRaised = base.dateRaised;
    const z = findZone(d.unit, d.room); if (z) applyZone(d, z.x, z.y, z.plan.id); else if (base.plan) { d.plan = base.plan; d.x = base.x; d.y = base.y; }
    d.id = await S.store.nextRef(S.project.id, S.project.idPrefix, localNextRef); for (let k = 0; k < 50 && S.defects.some(x => x.id === d.id); k++) d.id = await S.store.nextRef(S.project.id, S.project.idPrefix, localNextRef); d.transcript = base.transcript; delete d.isNew; delete d.zoneHit;
    d.created = d.updated = t; d.createdBy = d.updatedBy = S.user.email; if (review) d.aiReview = true; d.history = [{ t, who: S.user.name, txt: 'Raised (' + d.source + '). ' + why }];
    await S.store.createDefect(S.project.id, d); made.push(d.id);
  }
  return made;
}

// One item as its own PDF (team layout: photos, plan with the pin, latest comment), then Share or Save. Uses the saved copy, so unsaved edits are not in it.
export async function sendItem(one) {
  const d = one && one.id ? one : ED && !ED.isNew ? S.defects.find(x => x.id === ED.d.id) : null; if (!d) return ED && !ED.isNew ? toast('Save the item first') : undefined;
  const nPh = (d.photos || []).filter(x => x.url).length + (d.history || []).reduce((n, h) => n + (h.photos || []).filter(x => x.url).length, 0), nPl = [d.plan && d.x != null, d.plan2 && d.x2 != null].filter(Boolean).length, nF = (d.files || []).length, nH = (d.history || []).length;
  let K = { sumPh: true, sumPl: true, photos: false, history: false, plans: false, docs: false }; try { Object.assign(K, JSON.parse(localStorage.getItem('sendPack') || '{}')); } catch (e) {}
  const row = (k, ic, t, sub, n) => `<label class="tg ${n === 0 ? 'off' : ''}"><span class="ic">${ic}</span><span class="nm">${t}<br><small class="muted">${sub}</small></span><input type="checkbox" id="sp_${k}" ${K[k] && n !== 0 ? 'checked' : ''} ${n === 0 ? 'disabled' : ''}><span class="sl"></span></label>`;
  modal(`<h2>📤 Send ${esc(d.id)}</h2><p class="note">The first page always has the item's details, description and latest update. Choose what else goes in the PDF.</p>
  <p class="small muted" style="margin:10px 0 4px">ON THE FIRST PAGE</p><div class="tgl">${row('sumPh', '📷', 'Latest photos', 'Up to 4 of the most recent', nPh)}${row('sumPl', '📍', 'Plan cut-out', 'A close-up of where it is pinned', nPl)}</div>
  <p class="small muted" style="margin:14px 0 4px">EXTRA PAGES</p><div class="tgl">${row('photos', '🖼', 'All photos', nPh + ' photo' + (nPh === 1 ? '' : 's') + ', four to a page, with date and who took them', nPh)}${row('history', '🕘', 'Full history', nH + ' entries: every comment, status change and edit, oldest first', nH)}${row('plans', '🗺', 'Full plan location', nPl ? 'The whole plan sheet' + (nPl > 1 ? 's' : '') + ' with the pin circled' : 'Not pinned yet', nPl)}${row('docs', '📎', 'Attached documents', nF ? nF + ' file' + (nF === 1 ? '' : 's') + ': PDFs and images are added in full, other files are listed' : 'No documents attached', nF)}</div>
  ${nF ? `<div id="spFl" class="spfl" ${K.docs ? '' : 'hidden'}>${d.files.map((f, i) => `<label><input type="checkbox" data-fi="${i}" checked> ${esc(f.name || 'Document ' + (i + 1))}</label>`).join('')}</div>` : ''}
  <div class="act"><button id="spAll">Everything</button><button id="spX">Cancel</button><button class="go" id="spGo">Build PDF</button></div>`);
  wireTg(); const ids = Object.keys(K); $('spX').onclick = closeModal;
  if ($('spFl')) $('sp_docs').addEventListener('change', e => $('spFl').hidden = !e.target.checked);
  $('spAll').onclick = () => ids.forEach(k => { const c = $('sp_' + k); if (!c.disabled) { c.checked = true; c.closest('.tg').classList.remove('off'); } }); if ($('spFl')) $('spFl').hidden = false;
  $('spGo').onclick = async () => {
    ids.forEach(k => K[k] = $('sp_' + k).checked); try { localStorage.setItem('sendPack', JSON.stringify(K)); } catch (e) {}
    const fi = [...document.querySelectorAll('[data-fi]:checked')].map(x => +x.dataset.fi); if (K.docs && nF && !fi.length) return toast('Tick at least one document, or switch Attached documents off'); closeModal();
    const p = S.project, bz = busy('Building the PDF for ' + d.id + '…');
    try {
      const full = K.photos || K.history || K.plans || K.docs;
      const b = await itemPdf(d, { ...K, files: fi }, t => bz.set(t || 'Building the PDF for ' + d.id + '…'));
      bz.done(); deliver(b, itemPdfName(d, full), 'PDF'); linkBox(d);
    } catch (e) { console.error(e); bz.done(); toast(/fetch|CORS/i.test(e.message) ? 'Photos or plans could not be read. Check your connection and try again.' : 'Could not build the PDF: ' + e.message, 6000); }
  };
}
// The single-item PDF, used by Send and by Email. K: what goes in (see sendItem); Email uses the choices last made in Send.
export function itemPdf(d, K, onStep) {
  const where = [d.unit ? 'Unit ' + d.unit : '', d.room].filter(Boolean).join(', ');
  return buildPdf([d], { single: true, team: true, comments: true, photos: true, plans: false, sig: false, noPh: !K.sumPh, noSnip: !K.sumPl, pack: { ...K, files: K.files || [] }, title: 'Defect ' + d.id, sub: where || 'Single item', intro: 'This sheet covers one item. Please complete it and let us know when it is ready for inspection.', link: itemLink(d), linkText: `Open ${d.id} in ${APP.name}` }, { project: S.project, plans: S.plans, getBytes, logoResero: 'img/resero-navy.png', me: S.user.name }, onStep || (() => {}));
}
const itemPdfName = (d, full) => `${safeName(S.project.name)} - ${safeName(d.id)}${d.unit ? ' - Unit ' + safeName(String(d.unit)) : ''}${full ? ' - full record' : ''} - ${stamp()}.pdf`;
// What Email needs to build its PDF, with the Send choices last made on this device (photos and the plan cut-out by default)
export function mailCtx(d) {
  let K = { sumPh: true, sumPl: true, photos: false, history: false, plans: false, docs: false }; try { Object.assign(K, JSON.parse(localStorage.getItem('sendPack') || '{}')); } catch (e) {}
  if (K.docs) K.files = (d.files || []).map((_, i) => i);
  return { link: itemLink(d), pdfName: itemPdfName(d, K.photos || K.history || K.plans || K.docs), makePdf: () => itemPdf(S.defects.find(x => x.id === d.id) || d, K) };
}
export function emailItem(one) { const d = one && one.id ? one : ED && !ED.isNew ? S.defects.find(x => x.id === ED.d.id) : null; if (!d) return ED && !ED.isNew ? toast('Save the item first') : undefined; Mail.emailItem(d, { ...mailCtx(d), isNew: false }); }
// the item's link, to paste into the email with the PDF (the PDF also carries it)
function linkBox(d) {
  const u = itemLink(d), html = `<a href="${esc(u)}">${esc(d.id)}: ${esc(d.title || 'open in ' + APP.name)}</a>`;
  modal(`<h2>🔗 Link to ${esc(d.id)}</h2><p class="note">Paste this into your email with the PDF. It opens ${esc(d.id)} in ${esc(APP.name)} for anyone on the project. The PDF has the same link at the foot of each page.</p>
  <div class="lnkbox"><a href="${esc(u)}" target="_blank" rel="noopener">${esc(d.id)}: ${esc(d.title || '')}</a></div>
  <div class="act"><button id="lkX">Close</button><button id="lkU">Copy web address</button><button class="go" id="lkC">Copy link</button></div>`);
  const ok = t => { toast(t); };
  $('lkX').onclick = closeModal;
  $('lkU').onclick = async () => { try { await navigator.clipboard.writeText(u); ok('Web address copied'); } catch (e) { prompt('Copy the link', u); } };
  $('lkC').onclick = async () => { try { await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([u], { type: 'text/plain' }) })]); ok('Link copied: paste it into your email'); } catch (e) { try { await navigator.clipboard.writeText(u); ok('Web address copied'); } catch (x) { prompt('Copy the link', u); } } };
}
const wireTg = () => document.querySelectorAll('.tg input').forEach(x => x.onchange = () => x.closest('.tg').classList.toggle('off', !x.checked));

/* ================================================================ export */
export function getBytes(u) { return (async () => { const src = u.startsWith('data:') ? u : await imgUrl(u); let r = await fetch(src, { mode: 'cors' }); if (!r.ok) r = await fetch(src + (src.includes('?') ? '&' : '?') + 'pdf=' + Date.now(), { mode: 'cors', cache: 'no-store' }); if (r.status === 403 || r.status === 404) { const fixed = await relink(u); if (fixed) r = await fetch(fixed, { mode: 'cors' }); } if (!r.ok) throw new Error('fetch ' + r.status); return await r.arrayBuffer(); })(); }
// A stored file whose download link has gone stale (its access token changed): ask storage for a fresh link and save it on the document
async function relink(u) { try { const d = ((S.fm || {}).docs || []).find(x => x.url === u) || ((S.fm || {}).rdocs || []).find(x => x.url === u); if (!d || !d.path || !S.store.freshUrl) return '';
  const nu = await S.store.freshUrl(d.path); if (!nu || nu === u) return ''; d.url = nu; if (can.edit()) S.store.patchItem(S.project.id, d.restrictedAt ? 'rdocs' : 'docs', d.id, { url: nu }).catch(() => {}); return nu; } catch (e) { return ''; } }
export function openExport() {
  const L = filtered(), p = S.project;
  modal(`<h2>Export</h2>
  <label class="f">Which defects<select id="xScope"><option value="f">Current filtered list (${L.length})</option><option value="o">Everything not closed (${S.defects.filter(d => d.status !== 'Closed').length})</option><option value="a">All defects (${S.defects.length})</option></select></label>
  <label class="f" style="margin-top:8px">Report type<select id="xKind"><option value="t">Team report (to share with subcontractors)</option><option value="f">Formal schedule (Appendix to the Certificate of Practical Completion)</option></select></label>
  <label class="f" style="margin-top:8px">Report title<input id="xTitle" value="${esc('Defects Schedule')}"></label>
  <label class="f" style="margin-top:8px">Subtitle<input id="xSub" value="${esc('Defects schedule')}"></label>
  <div class="opt"><input type="checkbox" id="xPh" checked><label for="xPh">Detail pages with photos (items with a photo or pin)</label></div>
  <div class="opt"><input type="checkbox" id="xPl" checked><label for="xPl">Floor plans with the pins</label></div>
  <div class="opt"><input type="checkbox" id="xCm"><label for="xCm">Latest comment on each item (includes engineer and consultant comments)</label></div>
  <div class="opt"><input type="checkbox" id="xDoc"><label for="xDoc">Linked documents: a list with a link to open each document attached to an item (PDF schedule and Excel register) <span class="muted small" id="xDocN"></span></label></div>
  <div class="opt"><input type="checkbox" id="xSig"><label for="xSig">Sign-off block (Engineer and Contractor)</label></div>
  <div class="btnlist" style="margin-top:10px">
    <button id="xPdf">📄 PDF schedule<small>Resero and client branding, linked</small></button>
    <button id="xPc">📑 Schedule of Deferred Works<small>For the Certificate of Practical Completion: a short covering note and a summary that points to Resero Site for the detail. Choose any lists to print behind it. Always the whole project.</small></button>
    <button id="xUnits">🏠 Wall sheets per unit<small>One A4 page per unit and common area, open items, photo, unit plan with pins, tick boxes for sub, contractor and consultant, to print and pin up</small></button>
    <button id="xXls">📊 Excel register<small>One row per defect, plus summary</small></button>
    <button id="xCsv">🧾 CSV (Procore)<small>Import into Procore Punch List</small></button>
    ${S.defects.some(selfClose) ? `<button id="xReg">📋 Contractor's register (their format)<small>Unit, Description, Contractor, Interior/Exterior, Completed, as ${esc((S.project.selfCloseSources || []).join(', '))} has always been sent</small></button>` : ''}
    <button id="xEv">🔎 Evidence held elsewhere<small>Comments that mention Procore, a CAN, an RFI or an email, to find and attach</small></button>
    <button id="xZip">🗂 Every file (zip)<small>PDF, Excel, CSV and photos</small></button>
  </div><p class="note" id="xSt"></p><div class="act"><button id="xX">Close</button></div>`);
  const sel = () => { const v = $('xScope').value; const r = v === 'f' ? filtered() : v === 'o' ? S.defects.filter(d => d.status !== 'Closed') : S.defects.slice(); return r.sort((a, b) => natural(a.id, b.id)); };
  // The type sets the wording: a team report has no practical completion wording, no engineer sign-off and no comments, so it can go straight to subcontractors.
  $('xKind').onchange = () => { const t = $('xKind').value === 't'; $('xTitle').value = t ? 'Defects Schedule' : (p.pdfTitle || 'Schedule of Defects and Omissions'); $('xSub').value = t ? 'Defects schedule' : (p.pdfSub || 'Appendix to the Certificate of Practical Completion'); $('xSig').checked = !t && p.pdfSig !== false; $('xCm').checked = !t; };
  const o = () => ({ team: $('xKind').value === 't', comments: $('xCm').checked, docs: $('xDoc').checked, title: $('xTitle').value, sub: $('xSub').value, photos: $('xPh').checked, plans: $('xPl').checked, sig: $('xSig').checked, intro: $('xKind').value === 't' ? 'Each item has a reference (ID). Click a blue ID to go to its detail page with photos, and click a pin on a plan to go to that item. Please complete each item in your trade and let us know when it is ready for inspection.' : p.pdfIntro || 'Each item has a reference (ID). Click a blue ID to go to its detail page with photos, and click a pin on a plan to go to that item. Items with ' + ((p.sevMajor || []).length ? 'a ' + sevLabel(p).toLowerCase() + ' of "' + p.sevMajor.join('" or "') + '"' : 'a "Major" severity') + ' must be closed before practical completion can be certified; all other open items are to be completed within the agreed timeframes and in any case within the Defects Notification Period.' });
  // Where a linked document opens: a document from the library uses its current address (the one kept on the item can go stale);
  // a restricted document is named but never linked, as the PDF may be passed on.
  const docInfo = fl => { const F = S.fm || {}, lib = fl.docId && (F.docs || []).find(x => x.id === fl.docId), r = fl.docId && (F.rdocs || []).find(x => x.id === fl.docId);
    if (r || (lib && lib.restrictedAt)) return { restricted: true, url: '' }; return { url: (lib && (lib.link || lib.url)) || fl.link || fl.url || '' }; };
  const ctx = () => ({ project: p, plans: S.plans, getBytes, logoResero: 'img/resero-navy.png', me: S.user.name, docInfo, itemLink });
  const docCount = () => { const L = sel(), n = L.reduce((t, d) => t + (d.files || []).length, 0), k = L.filter(d => (d.files || []).length).length; $('xDocN').textContent = n ? `(${n} document${n === 1 ? '' : 's'} on ${k} item${k === 1 ? '' : 's'} in this list)` : '(none on the items in this list)'; $('xDoc').disabled = !n; if (!n) $('xDoc').checked = false; };
  docCount(); $('xScope').addEventListener('change', docCount);
  const st = t => $('xSt').textContent = t, nm = safeName(p.name);
  const run = async fn => { document.querySelectorAll('#mbox .btnlist button').forEach(b => b.disabled = true); try { await fn(); } catch (e) { console.error(e); st(''); toast(/fetch|Failed to fetch|CORS/i.test(e.message) ? 'Photos or plans could not be read for the export. Check the storage CORS setting (README step 6).' : e.message, 6000); } finally { document.querySelectorAll('#mbox .btnlist button').forEach(b => b.disabled = false); } };
  $('xX').onclick = closeModal;
  $('xPdf').onclick = () => run(async () => { const L = sel(); if (!L.length) return toast('Nothing to export'); st('Building the PDF…'); const b = await buildPdf(L, o(), ctx(), st); st(''); deliver(b, `${nm} - ${safeName(o().title)} - ${stamp()}.pdf`, 'PDF schedule'); });
  $('xXls').onclick = () => run(async () => { st('Building the Excel file…'); const b = await buildXlsx(sel(), { ...ctx(), docs: $('xDoc').checked }); st(''); deliver(b, `${nm} - Defects Register - ${stamp()}.xlsx`, 'Excel register'); });
  $('xCsv').onclick = () => run(async () => deliver(buildCsv(sel()), `${nm} - Procore punch list - ${stamp()}.csv`, 'CSV'));
  if ($('xReg')) $('xReg').onclick = () => {
    modal(`<h2>Contractor's register</h2><p>Two ways to get it in the format the contractor already uses:</p><div class="btnlist">
      <button id="rgOwn">📂 Update their latest copy<small>Choose the last spreadsheet they sent. You get their own file back with Completed filled in from the app and any new items added at the end. Their layout, logo and every other row stay as they are.</small></button>
      <button id="rgNew">📋 Make a fresh copy from the app<small>Same columns and heading. Holds only the register items in the app (${S.defects.filter(selfClose).length}), so rows completed before they were loaded are not in it.</small></button>
      </div><input type="file" id="rgF" accept=".xlsx" hidden><div class="act"><button id="rgX">Close</button></div>`);
    $('rgX').onclick = closeModal; $('rgOwn').onclick = () => $('rgF').click();
    $('rgF').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) { closeModal(); Sync.fromFile(f); } };
    $('rgNew').onclick = async () => { closeModal(); try { const b = await buildRegisterXlsx(S.defects.filter(selfClose), ctx()); deliver(b, `${nm} - Pre-Settlement Defect List - ${stamp()}.xlsx`, 'Contractor register'); } catch (x) { console.error(x); toast('Could not build it: ' + x.message, 6000); } };
  };
  $('xEv').onclick = () => run(async () => { const n = evidenceRefs(sel()).length; if (!n) return toast('No comments in this selection refer to evidence held elsewhere'); const b = await buildEvidenceXlsx(sel(), ctx()); deliver(b, `${nm} - Evidence to collect - ${stamp()}.xlsx`, 'Evidence list'); });
  $('xPc').onclick = () => {
    let sv = {}; try { sv = JSON.parse(localStorage.getItem('pcSections') || '{}'); } catch (e) {}
    const isOn = s => sv[s[0]] === undefined ? s[2] : sv[s[0]];
    const pr = S.project, oneMonth = pr.pcDate ? (() => { const d = new Date(pr.pcDate + 'T00:00'); d.setMonth(d.getMonth() + 1); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); })() : '';
    const tc = n => String(n || '').replace(/\b\w/g, c => c.toUpperCase()), oldT = /^Practical completion action list$/i;
    modal(`<h2>Schedule of Deferred Works</h2><p class="note">For the appendix to the Certificate of Practical Completion. Page 1 is a short front page: the covering note and a summary of the defects, warranties and other items outstanding, each pointing to Resero Site for the detail. Tick any lists you also want printed.</p>
      <div class="grid"><label class="f full">From<input id="pcF" value="${esc(pr.pcFrom || sv._from || tc(S.user.name) + ', Resero Property')}"></label>
      <label class="f">Complete by<input id="pcB" type="date" value="${esc(pr.pcBy || sv._by || oneMonth)}"></label>
      <label class="f full">Covering note ({by} becomes the date)<textarea id="pcN" style="min-height:90px">${esc(String(pr.pcNote || PC_NOTE).replace('This schedule is issued as an appendix to the Certificate of Practical Completion under clause 10.4.3(a).', 'This schedule accompanies the Certificate of Practical Completion issued under clause 10.4.3(a).'))}</textarea></label></div>
      ${PC_SECTIONS.map(s => `<div class="opt"><input type="checkbox" id="pcs_${s[0]}" ${isOn(s) ? 'checked' : ''}><label for="pcs_${s[0]}">${esc(s[1])}</label></div>`).join('')}
      <label class="f" style="margin-top:8px">Report title<input id="pcT" value="${esc(sv._title && !oldT.test(sv._title) ? sv._title : 'Schedule of Deferred Works')}"></label>
      <p class="note" id="pcSt"></p><div class="act"><button id="pcX">Cancel</button><button class="go" id="pcGo">Build PDF</button></div>`);
    $('pcX').onclick = closeModal;
    $('pcGo').onclick = async () => { const sec = {}; PC_SECTIONS.forEach(s => sec[s[0]] = $('pcs_' + s[0]).checked); sec._title = $('pcT').value.trim() || 'Schedule of Deferred Works'; sec._from = $('pcF').value.trim(); sec._by = $('pcB').value;
      const keepP = { pcFrom: sec._from, pcBy: sec._by, pcNote: $('pcN').value.trim() }; if (can.admin() && ['pcFrom', 'pcBy', 'pcNote'].some(k => (pr[k] || '') !== keepP[k])) { try { await S.store.updateProject(pr.id, keepP); Object.assign(pr, keepP); } catch (e) {} }
      try { localStorage.setItem('pcSections', JSON.stringify(sec)); } catch (e) {}
      const s2 = t => $('pcSt').textContent = t; $('pcGo').disabled = true;
      try { s2('Building the schedule…'); const b = await buildPcReport(S.defects.slice(), S.fm || {}, ctx(), s2, { sections: sec, title: sec._title, from: sec._from, by: sec._by, note: $('pcN').value.trim(), link: location.origin + location.pathname }); s2(''); deliver(b, `${nm} - ${safeName(sec._title)} - ${stamp()}.pdf`, 'PDF'); }
      catch (e) { console.error(e); s2(''); toast(e.message, 6000); } finally { $('pcGo').disabled = false; } };
  };
  $('xUnits').onclick = () => run(async () => { const L = sel().filter(d => d.status !== 'Closed'); if (!L.length) return toast('No open items to print'); st('Building the wall sheets…'); const b = await buildUnitSheets(L, ctx(), st, o()); st(''); deliver(b, `${nm} - Wall sheets per unit - ${stamp()}.pdf`, 'PDF'); });
  $('xZip').onclick =() => run(async () => { const b = await buildZip(sel(), o(), ctx(), st); st(''); deliver(b, `${nm} - Defects export - ${stamp()}.zip`, 'Zip'); });
}

/* ================================================================ menu */
export function openMenu(page) {
  const a = can.admin(), site = can.raise() && !can.client(), on = (id, fn) => { if ($(id)) $(id).onclick = () => { closeModal(); fn(); }; };
  // project set-up lives on its own page so the everyday menu stays short
  if (page === 'setup') {
    modal(`<h2>Project set-up</h2><div class="btnlist">
    <button id="mCk">🚀 Set-up checklist (${Setup.progress().join(' of ')})<small>What this project still needs, with a button to each step</small></button>
    <button id="mSet">⚙ Project settings<small>Details, logos, lists, units</small></button><button id="mUsers">👥 Users and access<small>Invite people, set roles</small></button><button id="mPlans">▦ Plans<small>Upload and order floor plans</small></button><button id="mZones">⬠ Room boundaries<small>Draw rooms so pins find their room</small></button>
    <button id="mDig">✉ Email digests<small>Daily, weekly or monthly emails with what each person needs to do</small></button>
    <button id="mDue">📅 Due dates<small>${S.defects.filter(d => ['Open', 'In progress', 'Disputed'].includes(d.status) && !d.targetDate).length} open items have no due date. New items get ${S.project.dueDays || 7} working days</small></button>
    <button id="mAI">✨ AI<small>Interpreter settings</small></button>
    <button id="mTpl">📦 Save set-up as a template<small>Start the next project with the same categories, lists and rules</small></button>
    <button id="mFbR">📊 Feedback received<small>What the team has said, and the try-out link to send people</small></button>
  </div><div class="act"><button id="msBack">‹ Menu</button><button id="mX">Close</button></div>`);
    $('msBack').onclick = () => openMenu(); $('mX').onclick = closeModal;
    on('mCk', () => Setup.checklist()); on('mSet', () => Admin.projectSettings(S.project)); on('mUsers', Admin.usersDialog); on('mPlans', Admin.plansDialog); on('mZones', () => Admin.zoneEditor(PV));
    on('mDig', async () => (await import('./digest.js')).digestDialog()); on('mDue', dueDialog); on('mAI', () => Admin.aiSettings()); on('mTpl', Setup.saveTemplate); on('mFbR', Try.results);
    return;
  }
  modal(`<h2>${esc(S.project.name)}</h2><p class="note">You are ${esc(ROLES[S.role] || '')}${S.sup ? ' and a system administrator' : ''} on this project.</p>
  <div class="btnlist">
    ${S.sup ? '<button id="mNext" class="go">✨ Open the new version<small>The same records in simpler screens. This one stays here, and you can switch back at any time</small></button>' : ''}
    <button id="mFind">🔍 Search everything<small>Tools, defects, units, products. Spelling does not need to be exact</small></button>
    ${Clock.available() ? '<button id="mClock">⏱ Time clock<small>Your own hours by project, variations kept apart, weekly file for Harvest. Only you can see it</small></button>' : ''}
    ${can.client() && mayUse('dash') ? '<button id="mDueV">📅 What\'s due<small>Maintenance, compliance, warranties, the defects period, and anything overdue</small></button>' : ''}
    ${a ? `<button id="mSetup">⚙ Project set-up<small>Checklist (${Setup.progress().join(' of ')}), settings, users and access, plans, rooms, AI, email digests, due dates</small></button>` : ''}
    ${can.edit() && unpinned().length ? `<button id="mPinQ">📍 Items to pin (${unpinned().length})<small>Go through open items that have no pin, one at a time</small></button>` : ''}
    ${can.write() ? '<button id="mTick">📄 Scan a site tick sheet<small>Photograph a printed sheet: ticks and handwriting are read by the AI</small></button>' : ''}
    ${can.write() && Sync.available() ? '<button id="mSync">🔄 Update the contractor\'s spreadsheet<small>Two-way: completed rows close items here, closed items are ticked off in the Excel register</small></button>' : ''}
    ${can.edit() ? '<button id="mImp">⬆ Import register<small>Excel, CSV or a v1 backup file</small></button>' : ''}
    ${can.edit() && !a ? '<button id="mAI">✨ AI<small>Interpreter settings</small></button>' : ''}
    ${canInstall() ? `<button id="mInst">📲 Install ${/Android|iPhone|iPad/.test(navigator.userAgent) ? 'on this phone' : 'as a desktop app'}<small>${/Android|iPhone|iPad/.test(navigator.userAgent) ? 'Home screen app, stays signed in' : 'Opens in its own window from the Start menu or Dock'}</small></button>` : ''}
    ${can.realAdmin() ? `<button id="mViewAs">👁 View as…<small>${S.viewAs ? 'Currently viewing as ' + esc(ROLES[S.viewAs] || S.viewAs) + ' (tap to change or stop)' : 'Test the app as an editor, inspector, contractor, client or viewer'}</small></button>` : ''}
    ${site ? '<button id="mKeep">🗺 Save plans to this phone<small>So floor, ceiling, framing and elevation plans open with poor reception</small></button>' : ''}
    ${site ? '<button id="mCheck">✅ Site check<small>Test everything before you go on site</small></button>' : ''}
    <button id="mHelp">❓ Help<small>Quick guide, ask a question</small></button>
    <button id="mTry">🧪 15-minute try-out<small>Practise on a throwaway copy, then tell us what you think</small></button>
    <button id="mFb">💬 Send feedback<small>What works, what is confusing, what is missing</small></button>
    <button id="mReload">🔄 Reload app<small>Get the latest version (v${APP.version} now)</small></button>
    <button id="mProj">🗂 All projects<small>Switch project</small></button>
    <button id="mOut">⎋ Sign out<small>${esc(S.user.email)}</small></button>
  </div><p class="note" style="margin-top:12px">${esc(APP.name)} v${APP.version}${isDemo() ? ' · DEMO MODE (data stays in this browser)' : ''}</p><div class="act"><button id="mX">Close</button></div>`);
  on('mTry', Try.start); on('mFb', () => Try.feedback(false));
  on('mNext', () => { try { localStorage.setItem('rs-app', 'next'); } catch (e) {} location.href = 'next.html' + (isDemo() ? '?demo' : ''); }); on('mFind', () => Search.open()); on('mClock', () => Clock.openSheet()); on('mDueV', () => FM.setModule('dash')); if ($('mSetup')) $('mSetup').onclick = () => openMenu('setup');
  on('mPinQ', pinQueue); on('mTick', Tick.start); on('mSync', Sync.start);
  on('mImp', Admin.importDialog); on('mAI', () => Admin.aiSettings()); on('mCheck', siteCheck); on('mInst', () => installDialog(false)); on('mReload', reloadApp); on('mKeep', () => keepPlansOnPhone(true));
  on('mViewAs', () => { modal(`<h2>Test mode</h2><p>Try the app as another role on a <b>throwaway copy</b> of this project. Press every button you like: nothing is saved to the cloud, and leaving test mode throws the copy away.</p><div class="btnlist">${['admin', 'editor', 'inspector', 'contractor', 'client', 'viewer'].map(r => `<button data-va="${r}" class="${S.viewAs === r ? 'go' : ''}">${esc(ROLES[r] || r)}<small>${esc(ROLE_HELP[r] || '')}</small></button>`).join('')}${S.testMode ? '<button data-va="">Leave test mode</button>' : ''}</div><div class="act"><button id="vaX">Close</button></div>`); $('vaX').onclick = closeModal; $('mbox').querySelectorAll('[data-va]').forEach(b => b.onclick = () => { closeModal(); b.dataset.va ? enterTestMode(b.dataset.va) : leaveTestMode(); }); }); on('mHelp', helpDialog); on('mProj', showProjects); on('mOut', () => S.store.signOut()); $('mX').onclick = closeModal;
}

// Every tool in the app, for Search: what it is called, the words people might type for it, where it lives, and how to open it.
export function toolList() {
  if (!S.project) return [];
  const a = can.admin(), e = can.edit(), w = can.write(), M = '☰ Menu', T = [];
  const t = (ok, icon, title, kw, where, run, sub) => { if (ok) T.push({ icon, title, kw, where, run, sub }); };
  t(can.raise(), '＋', 'New defect', 'add raise create log record snag item pin photo dictate issue resident report', ['＋ round button, bottom right'], newDefectChooser, 'Pin it, photograph it, describe it');
  t(true, '⬇', 'Export: PDF schedule, Excel, photos', 'pdf excel xlsx csv zip print schedule report download send share list', ['Export button, top right'], openExport);
  t(a, '🚀', 'Set-up checklist', 'setup set up getting started new project steps wizard onboarding', [M, '⚙ Project set-up', '🚀 Set-up checklist'], () => Setup.checklist());
  t(a, '⚙', 'Project settings', 'details name address client logo units lists trades rooms sources categories severity prefix pdf title consent', [M, '⚙ Project set-up', '⚙ Project settings'], () => Admin.projectSettings(S.project));
  t(a, '👥', 'Users and access', 'invite add remove person people team member role permission admin editor contractor viewer share email password login', [M, '⚙ Project set-up', '👥 Users and access'], Admin.usersDialog);
  t(a, '▦', 'Upload and order plans', 'drawings floor plan sheets pdf elevation wall ceiling upload add layers', [M, '⚙ Project set-up', '▦ Plans'], Admin.plansDialog);
  t(a, '⬠', 'Room boundaries', 'zones rooms units outline draw boundary markers areas', [M, '⚙ Project set-up', '⬠ Room boundaries'], () => Admin.zoneEditor(PV));
  t(a, '📦', 'Save set-up as a template', 'template copy next project reuse clone', [M, '⚙ Project set-up', '📦 Save set-up as a template'], Setup.saveTemplate);
  t(a, '✉', 'Email digests', 'email digest daily weekly monthly summary notification reminder maynard marks miles', [M, '⚙ Project set-up', '✉ Email digests'], async () => (await import('./digest.js')).digestDialog());
  t(a, '📅', 'Due dates for defects', 'due date target date default working days deadline', [M, '⚙ Project set-up', '📅 Due dates'], dueDialog);
  t(e && unpinned().length, '📍', 'Items to pin (' + unpinned().length + ')', 'unpinned no pin missing location queue place', [M, '📍 Items to pin'], pinQueue);
  t(w, '📄', 'Scan a site tick sheet', 'paper printed handwriting tick ticked photograph sheet checklist scan', [M, '📄 Scan a site tick sheet'], Tick.start);
  t(w && Sync.available(), '🔄', "Update the contractor's spreadsheet", 'sync google sheet excel register two way link miles master list', [M, "🔄 Update the contractor's spreadsheet"], Sync.start);
  t(a && Sync.available(), '✉', 'Daily summary email', 'email summary daily notification recipients days weekend on off send test report', [M, "🔄 Update the contractor's spreadsheet", 'Daily summary email'], Sync.start);
  t(e, '⬆', 'Import a register', 'import excel csv json backup drop file maynard marks observation load', [M, '⬆ Import register'], Admin.importDialog);
  t(e, '✨', 'AI settings', 'ai gemini claude key helper voice dictation interpreter model google', [M, ...(can.admin() ? ['⚙ Project set-up'] : []), '✨ AI'], () => Admin.aiSettings());
  t(canInstall(), '📲', 'Install the app', 'install phone home screen desktop app download', [M, '📲 Install'], () => installDialog(false));
  t(true, '🔄', 'Reload app', 'update latest version refresh not updating old', [M, '🔄 Reload app'], reloadApp, 'Now on v' + APP.version);
  t(true, '🗺', 'Save plans to this phone', 'offline plans slow reception floor ceiling framing elevation download cache save phone', [M, '🗺 Save plans to this phone'], () => keepPlansOnPhone(true));
  t(true, '✅', 'Site check', 'test camera microphone storage offline coverage before site', [M, '✅ Site check'], siteCheck);
  t(true, '❓', 'Help and quick guide', 'how do i guide question instructions manual', ['? button, top right'], helpDialog);
  t(true, '▾', 'Filters', 'filter narrow unit block level trade category subcontractor responsible', ['⚑ Defects', '☰ List', '▾ Filters button'], () => { setTab('list'); S.fOpen = true; filterChips(); });
  t(w, '☑', 'Select several items', 'bulk multiple many close assign change status all at once tick', ['⚑ Defects', '☰ List', '☑ Select'], () => { setTab('list'); if (!S.bulk) bulkToggle(); });
  t(true, '▦', 'Plans view', 'plan drawing map pins floor', ['▦ Plans tab'], () => setTab('plan'));
  t(mayUse('dash'), '◫', 'Dashboard', 'overview summary numbers progress chart key dates handover pack contacts', ['◫ Dashboard'], () => FM.setModule('dash'));
  t(mayUse('dash'), '📅', "What's due", 'due overdue upcoming this month next soon calendar deadline bwof walk-through walkthrough defects period expiry expiring', ['◫ Dashboard', "What's due"], () => FM.setModule('dash'));
  t(mayUse('assets'), '▤', 'Assets and warranties', 'asset warranty warranties product guarantee register installer', ['▤ Assets & warranties'], () => FM.setModule('assets'));
  t(mayUse('maint'), '⟳', 'Maintenance', 'maintenance planned task schedule service due', ['⟳ Maintenance'], () => FM.setModule('maint'));
  t(mayUse('comp'), '✓', 'Compliance', 'compliance bwof code compliance certificate ccc consent', ['✓ Compliance'], () => FM.setModule('comp'));
  t(mayUse('docs'), '🗀', 'Documents', 'documents files o&m manual producer statement ps3 ps4 certificate handover', ['🗀 Documents'], () => FM.setModule('docs'));
  t(true, '🧪', '15-minute try-out', 'practice practise test mode training learn demo sandbox try', [M, '🧪 15-minute try-out'], Try.start);
  t(true, '💬', 'Send feedback', 'feedback suggestion complaint idea problem bug report comment', [M, '💬 Send feedback'], () => Try.feedback(false));
  t(a, '📊', 'Feedback received', 'feedback results responses survey testers', [M, '⚙ Project set-up', '📊 Feedback received'], Try.results);
  t(true, '🗂', 'All projects', 'switch change project other job list', ['‹ back arrow, top left'], showProjects);
  t(true, '⎋', 'Sign out', 'log out logout sign off account', [M, '⎋ Sign out'], () => S.store.signOut());
  return T;
}
export function filterBy(o) { FM.setModule('defects'); Object.assign(S.F, { q: '', block: '', level: '', unit: '', sev: '', trade: '', resp: '', sub: '', review: false, toReview: false, overdue: false, back: false, fresh: false, mine: false }, o); $('q').value = S.F.q || ''; filtersDirty = true; setTab('list'); render(); }

/* ================================================================ wiring */
function wire() {
  PV = new PlanView($('vp'), { onPlace, onPinTap: id => { if (HOOK.pinTap) return HOOK.pinTap(id); const d = S.defects.find(x => x.id === id); if (d) { S.sel = id; render(); openEditor(d); } }, canDragPins: () => can.write() && !can.contractor() && !ED, pinDragLabel: (id, x, y) => { const fp = S.plans.find(q => q.id === S.curPlan); if (!fp) return ''; const hit = locate(fp.zones, x, y) || {}; return [id, hit.unit ? 'Unit ' + hit.unit : '', hit.room || '', !hit.unit && !hit.room ? [fp.block ? 'Block ' + fp.block : '', fp.level || ''].filter(Boolean).join(' ') || fp.name || '' : ''].filter(Boolean).join(' · '); }, onPinMoved: movePin });
  Admin.init({ PV, render, reloadProject, showProjects, openProject, getBytes, showPlan, setTab, filtered, planViews, VIEW_TYPES, pickPoint, stopPlacing, remapElevationPins, pinPatch, pinQueue, unpinned, elevSpot, Sync });
  FM.init({ render, getBytes, filterBy }); const placeIt = (d, opt) => Placer.place(d, { pinPatch, elevSpot }, { rules: S.project.placeRules, ...(opt || {}) }); Tick.init({ render, reloadProject, pinPatch, placeIt }); Sync.init({ render, reloadProject, pinPatch, addSubs, placeIt });
  [['q', 'q', 'input'], ['fBlock', 'block', 'change'], ['fLevel', 'level', 'change'], ['fUnit', 'unit', 'change'], ['fSev', 'sev', 'change'], ['fTrade', 'trade', 'change'], ['fResp', 'resp', 'change'], ['fSub', 'sub', 'change'], ['fBy', 'by', 'change'], ['sort', 'sort', 'change']].forEach(([id, k]) => { if (id[0] === 'f') multiPick($(id), k); });
  [['q', 'q', 'input'], ['sort', 'sort', 'change']].forEach(([id, k, ev]) => $(id).addEventListener(ev, e => { S.F[k] = e.target.value; render(); }));
  $('bSel').onclick = bulkToggle; $('bulkX').onclick = bulkToggle; $('bulkbar').querySelectorAll('[data-b]').forEach(x => x.onclick = () => bulkAction(x.dataset.b));
  $('clr').onclick = () => { Object.assign(S.F, { q: '', block: '', level: '', unit: '', sev: '', trade: '', resp: '', sub: '', by: '', review: false, toReview: false, overdue: false, back: false, fresh: false, mine: false }); S.F.status = new Set(['Open', 'In progress', 'Ready for review', 'Disputed']); $('q').value = ''; filtersDirty = true; render(); };
  $('wBack').onclick = showProjects; $('pOut').onclick = () => S.store.signOut();
  Search.init({ tools: toolList, expiry: w => FM.warrantyExpiry(w), units: () => unitList(S.project), openDefect: d => { FM.setModule('defects'); S.sel = d.id; render(); openEditor(d); }, filterBy, showPlan: id => { FM.setModule('defects'); setTab('plan'); showPlan(id); }, fmGo: (m, q) => FM.goTo(m, q), help: q => { helpDialog(); if (q && $('hq')) $('hq').value = q; }, statusColour: s => SCOL[s] || '#999' });
  Try.init({ enterTestMode, leaveTestMode, saveLocal, bar: viewAsBar });
  Setup.init({ openProject, zones: () => Admin.zoneEditor(PV), sync: Sync.start, siteCheck, saveLocal });
  $('bFind').onclick = () => Search.open();
  document.addEventListener('keydown', e => { if (!S.project || !$('scrWork').classList.contains('on')) return; const typing = /INPUT|TEXTAREA|SELECT/.test((e.target.tagName || '')) || e.target.isContentEditable; if ((e.key === 'k' && (e.ctrlKey || e.metaKey)) || (e.key === '/' && !typing)) { e.preventDefault(); Search.open(); } });
  $('fTog').onclick = () => { S.fOpen = !$('fMore').classList.contains('open'); filterChips(); };
  $('bNew').onclick = async () => openEditor(await newDefect(), true, true);
  $('fab').onclick = newDefectChooser;
  $('fAttach').onchange = async e => { const fs = [...e.target.files]; e.target.value = ''; await addFiles(fs); };
  async function addFilesImpl(fs) { if (!ED) return; for (const f of fs) { if (f.size > 19 * 1024 * 1024) { toast(f.name + ' is over 19 MB'); continue; } const data = await new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(f); }); (ED.d.files = ED.d.files || []).push({ id: uid(), name: f.name, mime: f.type || 'application/octet-stream', data, t: new Date().toISOString(), by: S.user.name, isNew: true }); } collect(); openEditor(ED.d, ED.isNew, true); toast(fs.length + ' file' + (fs.length > 1 ? 's' : '') + ' attached; Save to keep'); }
  addFilesRef = addFilesImpl;
  $('fCam').onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (f) await addPhotos([f]); };
  $('bExport').onclick = openExport; $('bMenu').onclick = openMenu; $('bHelp').onclick = helpDialog;
  $('listToggle').onclick = () => { const h = $('main').classList.toggle('nolist'); $('listToggle').title = h ? 'Show the defects list' : 'Hide the defects list'; requestAnimationFrame(() => PV.fit()); };
  // the list always comes back when the app is opened: a hidden list was easy to miss and looked like the defects had gone
  if (S.local.noList) { S.local.noList = false; saveLocal(); }
  $('zfull').onclick = () => { const on = !$('planPane').classList.contains('full'); if (on) Nav.open('fullplan', () => { $('planPane').classList.remove('full'); document.body.classList.remove('fullplan'); $('zfull').textContent = '⛶'; requestAnimationFrame(() => PV.fit()); }); else Nav.closed('fullplan'); $('planPane').classList.toggle('full', on); document.body.classList.toggle('fullplan', on); $('zfull').textContent = on ? '✕' : '⛶'; $('zfull').title = on ? 'Exit full screen' : 'Full screen'; requestAnimationFrame(() => PV.fit()); };
  Nav.init(() => { modal(`<h2>Leave ${esc(APP.name)}?</h2><p>You are on the main screen. Going back again will leave the app.</p><div class="act"><button class="go" id="lvStay">Stay</button><button id="lvGo">Leave</button></div>`); $('lvStay').onclick = closeModal; $('lvGo').onclick = () => { $('modal').classList.remove('show'); Nav.leave(); }; });
  $('edClose').onclick = $('edCancel').onclick = () => tryCloseEditor(); $('edSave').onclick = saveEditor; $('edDel').onclick = deleteDefect; $('edSend').onclick = sendItem; $('edMail').onclick = emailItem; $('edBody').addEventListener('input', e => { const t = e.target; if (t && t.tagName === 'TEXTAREA') { t.style.height = 'auto'; t.style.height = Math.min(600, t.scrollHeight + 2) + 'px'; } });
  $('edPrev').onclick = () => step(-1); $('edNext').onclick = () => step(1);
  { const an = $('edAuto'); const sync = () => { const on = autoNext(); an.classList.toggle('on', on); an.title = on ? 'After saving or closing, the next item in the list opens. Click to switch off.' : 'Click to open the next item automatically after saving'; an.textContent = on ? '⏭ Auto-next on' : '⏭ Auto-next off'; }; sync(); an.onclick = () => { try { localStorage.setItem('autoNext', autoNext() ? '0' : '1'); } catch (e) {} sync(); }; } swipeWire($('edBody'));
  $('modal').addEventListener('click', e => { if (e.target.id === 'modal') dismissModal(); });
  document.querySelectorAll('#mtabs button').forEach(b => b.onclick = () => setTab(b.dataset.t));
  $('fPhoto').onchange = async e => { const fs = [...e.target.files]; e.target.value = ''; await addPhotos(fs); };
  document.addEventListener('keydown', e => { if (e.key !== 'Escape' || $('mk').classList.contains('show')) return; if ($('modal').classList.contains('show')) dismissModal(); else if (document.querySelector('.askov')) return; else if ($('sheet').classList.contains('show')) tryCloseEditor(); else if (placing) stopPlacing(); });
  document.addEventListener('pointerdown', e => { const b = e.target.closest && e.target.closest('button,.btn,.chip,label.opt,[data-p],[data-view],[data-el]'); if (!b || b.disabled) return; b.classList.add('tapped'); setTimeout(() => b.classList.remove('tapped'), 220); }, true);
  initDrop({ Admin, FM, Sub, addPhotos, addFiles, noteDrop, noteDropOpen, editorOpen: () => !!ED && $('sheet').classList.contains('show') });
}
// Quick-pick a typical defect: fills title, description, action, trade, type, severity and element; keeps location and photos.
// One-tap workflow: the responsible party marks it ready; the raiser (or an admin/editor) accepts or sends it back.
function workflowBar(w, con) {
  // the client's team comments on other people's items; an inspector reviews them (accept, reopen, decide a dispute)
  if (con && can.client()) return `<div class="wf"><button id="wfCmt" class="cmt">💬 Comment</button></div>`;
  const insp = con && can.inspector(); if (insp) con = false;
  const mine = w.createdBy === S.user.email, reviewer = !con && (mine || can.edit() || can.inspector());
  const b = [], cm = `<button id="wfCmt" class="cmt">💬 ${con ? 'Respond' : 'Comment'}</button>`, wrap = x => '<div class="wf">' + x.join('') + cm + '</div>';
  if (con && selfClose(w)) { if (w.status !== 'Closed') b.push('<button class="go" id="wfSelf">✔ Complete and close</button>'); if (w.status === 'Open') b.push('<button id="wfProg">🔧 In progress</button>'); return wrap(b); }
  // a disputed item goes to the reviewer: agree and close, or send it back with the reason
  if (w.status === 'Disputed' && reviewer) return wrap(['<button class="go" id="wfDAgree">✔ Agree and close</button><button class="warn" id="wfReopen">↩ Not agreed: send back</button>']);
  if (w.status === 'Disputed' && con) return '<p class="note">Disputed: waiting for the project team to decide.</p>' + wrap([]);
  if (w.status !== 'Closed' && w.status !== 'Ready for review' && !insp) b.push('<button class="go" id="wfReady">✅ Ready for inspection</button>');
  if (con && ['Open', 'In progress'].includes(w.status)) b.push('<button class="warn" id="wfDisp" title="Not a defect, not in the contract, or damage by others: say why">⚑ Dispute</button>');
  if (w.status === 'Open' && !insp) b.push('<button id="wfProg">🔧 In progress</button>');
  if (w.status !== 'Closed' && w.status !== 'Ready for review' && reviewer) b.push('<button id="wfAccept">✔ Close now</button>');   // the reviewer can close without waiting for it to be marked ready
  if (w.status === 'Ready for review' && reviewer) b.push('<button class="go" id="wfAccept">✔ Accept and close</button><button class="warn" id="wfReopen">↩ Reopen and send back</button>');
  if (w.status === 'Ready for review' && !reviewer) return '<p class="note">Marked ready for inspection; waiting for ' + esc(w.createdBy || 'the project team') + ' to review.</p>' + wrap([]);
  return wrap(b);
}
export function typicalPicker() {
  const list = typicalList(S.project); const cur = collect(); const room = (cur.room || '').toLowerCase();
  const draw = q => { q = (q || '').toLowerCase(); const L = list.filter(x => !q || (x.t + ' ' + x.d + ' ' + x.tr + ' ' + (x.el || '')).toLowerCase().includes(q)); const rank = x => (room && x.r && room.includes(x.r.toLowerCase())) ? 0 : 1; L.sort((a, b) => rank(a) - rank(b) || a.tr.localeCompare(b.tr));
    const tag = x => x.used ? `used ${x.used}× on this project` : x.src === 'library' ? 'Resero library' : x.src === 'project' ? 'this project' : '';
    $('tpList').innerHTML = L.length ? L.map((x, i) => `<button class="tp" data-i="${list.indexOf(x)}"><b>${esc(x.t)}</b><small>${esc(x.tr)} · ${esc(x.s)}${tag(x) ? ' · ' + esc(tag(x)) : ''}</small></button>`).join('') : '<p class="muted">Nothing matches. Type it in the title instead.</p>';
    $('tpList').querySelectorAll('.tp').forEach(b => b.onclick = () => { const x = list[+b.dataset.i]; const body = $('edBody'), set = (n, v) => { const el = body.querySelector(`[name=${n}]`); if (!el || v == null) return; if (el.tagName === 'SELECT' && ![...el.options].some(o => o.value === v)) { const o = document.createElement('option'); o.textContent = v; el.appendChild(o); } el.value = v; el.classList.add('aifill'); };
      set('title', x.t); set('desc', x.d); set('action', x.a); set('trade', x.tr); set('type', x.ty); set('severity', sevMatch(S.project, x.s) || (S.project.severities.includes(x.s) ? x.s : null)); set('element', x.el); if (x.r && !cur.room) set('room', x.r); collect(); Nav.refit(body); closeModal(); toast('Filled from typical defect; adjust as needed'); }); };
  modal(`<h2>Typical defects</h2><input id="tpQ" placeholder="Search, e.g. paint, door, sealant" style="width:100%;margin-bottom:8px"><div class="btnlist" id="tpList" style="max-height:55vh;overflow:auto"></div><p class="note">Titles used two or more times on this project appear here automatically. ${cur.title && can.edit() ? '<a href="#" id="tpAdd">Save the current defect as a typical for all Resero projects</a>' : ''}</p><div class="act"><button id="tpX">Close</button></div>`);
  $('tpX').onclick = closeModal;
  if ($('tpAdd')) $('tpAdd').onclick = async ev => { ev.preventDefault(); const t = templateFrom(cur); try { await S.store.addToLibrary('typicals', t, S.project.id); (S.lib = S.lib || []).push(t); toast('Added "' + t.t + '" to the Resero typical defects library'); draw($('tpQ').value); } catch (e) { toast('Could not save to the library: ' + e.message, 5000); } }; $('tpQ').oninput = e => draw(e.target.value); draw(''); setTimeout(() => $('tpQ').focus(), 50);
}
let addFilesRef = null;
export async function addFiles(fs) { if (addFilesRef) return addFilesRef(fs); }
export function newDefectChooser() {
  modal(`<h2>New defect</h2><div class="btnlist">
    ${S.plans.length ? '<button id="ndPin">📍 Pin on the plan<small>Start here: tap where it is, then photo, then say what is wrong</small></button>' : ''}
    <button id="ndCam">📷 Take a photo first<small>Opens the camera, then the form</small></button>
    <button id="ndType">✎ General defect or type it<small>Form without a pin</small></button>
  </div><div class="act"><button id="ndX">Cancel</button></div>`);
  $('ndX').onclick = closeModal;
  const go = async after => { closeModal(); openEditor(await newDefect(), true, true); after && after(); };
  $('ndCam').onclick = () => go(() => $('fCam').click());
  $('ndType').onclick = () => go();
  if ($('ndPin')) $('ndPin').onclick = () => { closeModal(); if (!S.plans.length) { toast('No plans in this project'); return; } setTab('plan'); startPlacing({ mode: 'new' }); };
}
async function addPhotos(fs) {
  if (!ED) return;
  try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (x) {} for (const f of fs) { try { ED.d.photos.push(await newPhoto(f)); } catch (x) { toast('Could not read that photo'); } } renderPhotos(); if (ED && ED.isNew) nextStep(); }
// Paste a screenshot or a copied picture straight into the open defect (Ctrl+V / Cmd+V). Text pastes into a box as normal.
document.addEventListener('paste', async e => {
  if (!ED || !$('edBody') || !$('edBody').offsetParent || !can.raise()) return;
  const imgs = [...((e.clipboardData && e.clipboardData.items) || [])].filter(i => i.kind === 'file' && /^image\//.test(i.type)).map(i => i.getAsFile()).filter(Boolean);
  if (!imgs.length) return;
  e.preventDefault();
  const at = new Date().toISOString().slice(0, 19).replace(/[T:]/g, '-');
  const fs = imgs.map((f, i) => f.name && f.name !== 'image.png' ? f : new File([f], `Screenshot ${at}${imgs.length > 1 ? ' ' + (i + 1) : ''}.${(f.type.split('/')[1] || 'png').replace('jpeg', 'jpg')}`, { type: f.type }));
  await addPhotos(fs); toast(fs.length === 1 ? 'Screenshot added' : fs.length + ' pictures added');
});
window.addEventListener('rd-defects-changed', () => { filtersDirty = true; render(); });
boot();
autoFitAll();

/* Active time: counts a minute only when the app is on screen and the person has tapped, typed or scrolled in the last 2 minutes */
const ActiveTime = (() => {
  let pid = null, lastAct = 0, pend = 0, tick = null;
  const day = () => new Date().toLocaleDateString('en-CA');
  const mark = () => { lastAct = Date.now(); };
  ['pointerdown', 'keydown', 'wheel', 'touchstart', 'scroll'].forEach(n => window.addEventListener(n, mark, { passive: true, capture: true }));
  const flush = () => { if (!pid || pend < 1 || !navigator.onLine || !S.store.addActive) return; const m = pend; pend = 0; S.store.addActive(pid, day(), m).catch(() => { pend += m; }); };
  document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); });
  return { start(p) { if (pid && pid !== p) flush(); pid = p; mark(); if (!tick) tick = setInterval(() => { if (!document.hidden && Date.now() - lastAct < 120000) pend++; if (pend >= 5) flush(); }, 60000); } };
})();
