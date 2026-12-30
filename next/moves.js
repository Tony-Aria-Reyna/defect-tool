// Every change to a defect from the new screens goes through here. The records are written exactly as the current app writes them,
// so both apps, the reports and the history read the same.
import { S, can, selfClose, unitList, saveLocal } from '../js/state.js';
import { uploadPhotos, uploadFiles, newPhoto } from '../js/photos.js';
import { nzDate, uid } from '../js/util.js';
import * as App from '../js/app.js';
import * as Mail from '../js/mailout.js';
import { note } from './ui.js';
const now = () => new Date().toISOString();
const fail = (what, e) => { console.error(what, e); note(`${what} was not saved: ${App.friendly(e)}`, { ms: 9000 }); };
const lean = L => (L || []).map(p => { const q = { ...p }; delete q.data; delete q.isNew; return q; });
const chip = label => App.bgSave(label);

// A step in the process: mark fixed, accept, send back, dispute, start, or just a comment.
// o: { status, label, text, photos (new, for the comment), proof (new, kept on the item), files, by }
export async function step(d, o) {
  const t = now(), who = o.by ? `${S.user.name} on behalf of ${o.by}` : S.user.name, pid = S.project.id, b = chip(d.id);
  try {
    const patch = { updated: t, updatedBy: S.user.email }, H = []; let txt = String(o.text || '').trim(), cmPh = [];
    if (o.photos && o.photos.length) { const up = await uploadPhotos(pid, d.id, o.photos), wait = up.filter(p => p.pending); cmPh = up.filter(p => !p.pending).map(p => ({ id: p.id, path: p.path, url: p.url, t: p.t, by: p.by })); if (wait.length) patch.photos = lean([...(d.photos || []), ...wait]); if (!txt) txt = o.photos.length > 1 ? 'Photos attached' : 'Photo attached'; }
    if (o.proof && o.proof.length) { patch.photos = lean([...(patch.photos || d.photos || []), ...await uploadPhotos(pid, d.id, o.proof)]); if (!txt) txt = `Photo${o.proof.length > 1 ? 's' : ''} of the completed work attached.`; }
    if (o.files && o.files.length) { patch.files = lean([...(d.files || []), ...await uploadFiles(pid, d.id, await App.filesToLibrary(pid, { ...d, files: o.files }))]); txt += (txt ? ' ' : '') + '[Attached: ' + o.files.map(f => f.name).join('; ') + ']'; }
    if (o.status && o.status !== d.status) patch.status = o.status;
    H.push({ t, who, txt: o.label ? o.label + (txt ? ': ' + txt : '.') : txt, ...(cmPh.length ? { photos: cmPh } : {}), ...(patch.status ? { st: [d.status, patch.status] } : {}) });
    await S.store.updateDefect(pid, d.id, patch, H); b.done(d.id); App.netbar(); return true;
  } catch (e) { b.fail(App.friendly(e)); fail(d.id, e); return false; }
}
export const STEP = {
  accept: { status: 'Closed', label: 'Accepted and closed' }, back: { status: 'Open', label: 'Reopened and sent back' }, ready: { status: 'Ready for review', label: 'Ready for inspection' },
  self: { status: 'Closed', label: 'Completed and closed by the contractor' }, start: { status: 'In progress', label: 'In progress' }, dispute: { status: 'Disputed', label: 'Disputed' }, agree: { status: 'Closed', label: 'Dispute agreed and closed' },
};

const NAME = { severity: 'category', source: 'raised by', dateRaised: 'date raised', targetDate: 'target date', desc: '', action: '' };
export const needsReason = k => ['severity', 'type', 'source', 'trade', 'element'].includes(k);
// Change one or more details, keeping what they were in the history
export async function change(d, patch0, why) {
  const t = now(), who = S.user.name, ch = [], H = [], patch = {};
  Object.entries(patch0).forEach(([k, v]) => { if ((d[k] ?? '') !== (v ?? '')) patch[k] = v ?? null; }); if (!Object.keys(patch).length) return true;
  Object.keys(patch).forEach(k => { if (k === 'targetDate') ch.push('target date ' + (nzDate(patch[k]) || 'cleared')); else if (k === 'dateRaised') ch.push('date raised ' + (nzDate(d[k]) || '-') + ' → ' + (nzDate(patch[k]) || '-')); else if (['status', 'severity', 'type', 'source', 'trade', 'element', 'responsible', 'subcontractor', 'block', 'level', 'unit', 'room', 'surface', 'item', 'title'].includes(k)) ch.push((NAME[k] || k) + ' ' + (d[k] || '-') + ' → ' + (patch[k] || '-')); });
  if ('plan' in patch || 'x' in patch) ch.push('pin ' + (patch.plan || patch.x != null ? 'moved' : 'removed')); if ('photos' in patch) ch.push('photos ' + (d.photos || []).length + ' → ' + (patch.photos || []).length);
  if (ch.length) H.push({ t, who, txt: 'Changed ' + ch.join('; ') + '.', ...('status' in patch ? { st: [d.status, patch.status] } : {}) }); if (why) H.push({ t, who, txt: why });
  [['desc', 'Description edited.'], ['action', 'Action required edited.']].forEach(([k, l]) => { if (k in patch) H.push({ t, who, txt: l, was: String(d[k] || ''), now: String(patch[k] || '') }); });
  if (patch.subcontractor) App.addSubs([patch.subcontractor]).catch(() => {});
  const b = chip(d.id); try { await S.store.updateDefect(S.project.id, d.id, { ...patch, updated: t, updatedBy: S.user.email }, H); b.done(d.id); return true; } catch (e) { b.fail(App.friendly(e)); fail(d.id, e); return false; }
}
export async function addPhotos(d, files) { if (!can.raise()) return false; const L = []; for (const f of files) { try { L.push(await newPhoto(f)); } catch (e) { note('Could not read ' + f.name); } } if (!L.length) return; const up = await uploadPhotos(S.project.id, d.id, L); return change(d, { photos: lean([...(d.photos || []), ...up]) }); }

// A new defect. Returns its number once it is safely stored (on the phone when there is no signal).
export async function create(d, cm) {
  const pid = S.project.id, t = now(), b = chip('new defect');
  try {
    if (!d.title) d.title = String(d.desc || 'Defect').split(/[.,;]/)[0].slice(0, 70);
    if (d.source) { S.local.srcBy = { ...(S.local.srcBy || {}), [pid]: d.source }; saveLocal(); } if (d.subcontractor) App.addSubs([d.subcontractor]).catch(() => {});
    d.id = await S.store.nextRef(pid, S.project.idPrefix, App.localNextRef); for (let k = 0; k < 50 && S.defects.some(x => x.id === d.id); k++) d.id = await S.store.nextRef(pid, S.project.idPrefix, App.localNextRef);
    d.photos = lean(await uploadPhotos(pid, d.id, d.photos || [])); d.files = lean(await uploadFiles(pid, d.id, d.files || []));
    const H = [{ t, who: S.user.name, txt: `Raised (${d.source}). Status ${d.status}.` }]; if (cm) H.push({ t, who: S.user.name, txt: cm }); if (d.aiPending) H.push({ t, who: S.user.name, txt: 'Site note recorded out of coverage; waiting for the AI.' });
    const rec = { ...d, created: t, createdBy: S.user.email, updated: t, updatedBy: S.user.email, history: H }; delete rec.isNew; delete rec.zoneHit;
    await S.store.createDefect(pid, rec); b.done(d.id); App.netbar(); return d.id;
  } catch (e) { b.fail(App.friendly(e)); fail('The new defect', e); return ''; }
}

// What this person may do next with an item
export function movesFor(d) {
  const lim = App.limited(d), con = lim && can.contractor(), cli = lim && can.client(), insp = lim && can.inspector(), mine = d.createdBy === S.user.email, rev = !con && !cli && (mine || can.edit() || can.inspector()), st = d.status, M = [];
  if (!can.raise() || cli) return { M, talk: can.raise() };
  if (con && selfClose(d)) { if (st !== 'Closed') M.push(['self', 'Done, close it', 'go']); if (st === 'Open') M.push(['start', 'Working on it']); return { M, talk: true }; }
  if (st === 'Disputed') { if (rev) M.push(['back', 'Not agreed'], ['agree', 'Agree, close it', 'go']); return { M, talk: true }; }
  if (st === 'Ready for review') { if (rev) M.push(['back', 'Not fixed', 'no'], ['accept', 'Fixed, close it', 'go']); return { M, talk: true }; }
  if (st === 'Closed') { if (rev) M.push(['back', 'Open it again']); return { M, talk: true }; }
  if (con) { M.push(['ready', 'It is fixed', 'go']); if (st === 'Open') M.push(['start', 'Working on it']); M.push(['dispute', 'Dispute it']); }
  else if (!insp) { M.push(['accept', 'Close it'], ['ready', 'Mark as fixed']); } else M.push(['accept', 'Close it']);
  return { M, talk: true };
}
export async function remove(d) {
  const pid = S.project.id, pre = (S.project.idPrefix || 'D') + '-', num = i => i.startsWith(pre) ? parseInt(i.slice(pre.length), 10) : NaN, n = num(d.id);
  try { await S.store.deleteDefect(pid, d.id); (d.photos || []).forEach(p => p.path && S.store.deleteFile(p.path)); if (!isNaN(n)) { const hi = Math.max(0, ...S.defects.filter(x => x.id !== d.id).map(x => num(x.id)).filter(x => !isNaN(x))); if (n > hi) { if (S.store.releaseRef) await S.store.releaseRef(pid, n, hi); S.project.seq = Math.min(S.project.seq || 0, hi); } } note(d.id + ' deleted'); return true; }
  catch (e) { note('Could not delete it: ' + App.friendly(e), { ms: 7000 }); return false; }
}
export { uid, unitList };
