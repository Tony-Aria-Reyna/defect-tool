// Procore mirror, the screen: bring in one pull file, then show where the trail between advice, instruction and price
// is broken, who holds each open item, and the chain around any one item. Procore stays the shared record; this is the
// contract administrator's own view of it. The conversion and the gap rules are in pcmirror.js.
import { S } from './state.js';
import { $, esc, toast, modal, closeModal, busy, nzDate, nzDT, todayISO } from './util.js';
import { COLL, all, of, body, st, outBox, F, view, infoState, infoOpen, isOwed, needOf, scorecard } from './contract.js';
import { toItems, gaps, trail, isMirror } from './pcmirror.js';

const META = '_procore', KEEP = ['needBy', 'promised', 'timeRefs', 'impact', 'notes', 'ownerSet'];   // what is added by hand survives a fresh pull
export const meta = () => all().find(x => x.id === META) || null;
const mirrored = () => of('info').filter(i => i.pcKind);
let OPEN = {};

export async function importMirror(file) {
  let j; try { j = JSON.parse(await file.text()); } catch (e) { j = null; }
  if (!isMirror(j)) return toast(`${file.name}: not a Procore pull file`, 7000);
  const L = toItems(j), have = Object.fromEntries(of('info').map(i => [i.id, i])), stamp = new Date().toISOString(), b = busy('Bringing in ' + L.length + ' Procore items…'); let nu = 0, ch = 0;
  // Earlier CSV imports numbered CIs and price submissions alike ("cor-78"), so they overwrote each other. Carry any hand-entered
  // fields across to the new item where the subject matches, then drop the old rows.
  const stale = of('info').filter(i => /^cor-\d+$/.test(i.id) && /^Procore/.test(i.src || ''));
  const out = L.map(n => { const o = have[n.id] || stale.find(x => String(x.subject || '').trim() === String(n.subject || '').trim()); if (!o) { nu++; return { ...n, updated: stamp, updatedBy: S.user.email }; }
    const m = { ...(have[n.id] || {}), ...n }; KEEP.forEach(k => { if (o[k] != null && o[k] !== '') m[k] = o[k]; }); if (o.ownerSet) { m.owner = o.owner; m.person = o.person; }
    if (!have[n.id]) nu++; else if (['status', 'due', 'answered', 'owner', 'subject'].some(k => (o[k] || '') !== (m[k] || '')) || JSON.stringify(o.links || []) !== JSON.stringify(m.links || [])) ch++;
    return { ...m, updated: stamp, updatedBy: S.user.email }; });
  // items from an earlier pull that this pull no longer holds (deleted in Procore, or renamed in an earlier version of the matching) go
  const keep = new Set(L.map(i => i.id)), prev = mirrored(); if (L.length >= 0.9 * prev.length) stale.push(...prev.filter(i => !keep.has(i.id) && !stale.includes(i)));
  const kinds = {}; L.forEach(i => kinds[i.pcKind] = (kinds[i.pcKind] || 0) + 1);
  out.push({ id: META, kind: '_pc', pulled: j.pulled || stamp, project: j.projectName || '', host: j.host || '', count: L.length, kinds, brought: stamp, updated: stamp, updatedBy: S.user.email });
  try { await S.store.bulkSave(S.project.id, COLL, out); for (const x of stale) await S.store.deleteItem(S.project.id, COLL, x.id);
    toast(`${file.name}: ${nu} new, ${ch} changed, ${L.length - nu - ch} unchanged${stale.length ? `, ${stale.length} old rows removed` : ''}`, 8000); }
  catch (e) { toast('Could not bring it in: ' + e.message, 7000); } b.done();
}

const days = (a, b) => Math.round((new Date(b) - new Date(a)) / 864e5);
const link = i => i.url ? ` <a href="${esc(i.url)}" target="_blank" rel="noopener" title="Open in Procore">↗</a>` : '';

export function pcView() {
  const M = meta(), L = mirrored(), today = todayISO();
  const imp = `<button class="btn2 ${M ? '' : 'go'}" id="pcImp">⬆ Procore pull file</button><input type="file" id="pcFile" accept=".json,application/json" hidden>`;
  if (!L.length) { body(`<div class="fbar"><span style="flex:1"></span>${imp}</div><div class="empty2"><b>Nothing brought in from Procore yet.</b> A pull file holds every RFI, submittal, CAN, CI, price submission and notice on the project, with the links between them. Ask Claude to pull it from Procore, then bring the file in here. Nothing is ever written back to Procore.</div>`); return wire(); }
  const G = gaps(L, today), n = k => (G.find(g => g.k === k) || { rows: [] }).rows.length, hrs = M && M.pulled ? (Date.now() - new Date(M.pulled)) / 36e5 : null;
  const R = L.filter(i => i.pcKind === 'RFI' && infoOpen(i)), late = R.filter(i => infoState(i).left < 0), mine = R.filter(i => /Matt Wickham|Resero/i.test(i.owner || ''));
  const SB = L.filter(i => i.pcKind === 'Submittal' && infoOpen(i)), SC = scorecard(L).filter(s => s.open), k = (b, s) => `<div class="kpi"><span>${s}</span><b>${b}</b></div>`;
  body(`<div class="fbar"><p class="muted small" style="margin:0">Pulled from Procore ${M && M.pulled ? esc(nzDT(M.pulled)) : ''}${hrs != null && hrs > 24 ? ` · ${st(hrs < 48 ? 'over a day old' : Math.floor(hrs / 24) + ' days old', 'warn')}` : ''} · ${L.length} items${M && M.project ? ' · ' + esc(M.project) : ''}</p><span style="flex:1"></span><button class="btn2" id="pcTidy">Procore tidy-up list</button>${imp}</div>
    <div class="kpis">${k(`${late.length} of ${R.length}`, `Open RFIs past their date${mine.length ? ` · ${mine.length} held by Resero` : ''}`)}${k(SB.length, `Open submittal revisions · ${SB.filter(i => /can be closed/.test(i.closeNote || '')).length} can be closed`)}${k(n('canNoCi'), 'CANs with no instruction')}${k(n('vpsOpen') + n('vpsNoCi'), `Prices awaiting assessment · ${n('vpsNoCi')} with no CI`)}${k(n('ciDraft'), 'CIs drafted, not issued')}</div>
    ${SC.length ? `<h3 class="pch">Who holds what</h3><table class="ftable"><tr><th>Held by</th><th>Open</th><th>Past date required</th><th>Worst</th><th class="hm">Closed on time</th></tr>${SC.map(s => `<tr><td><b>${esc(s.owner)}</b></td><td>${s.open}</td><td>${s.late ? st(s.late + ' late', 'bad') : st('None', 'ok')}</td><td>${s.worst ? s.worst + ' WD' : ''}</td><td class="hm">${s.closed ? Math.round(100 * s.onTime / s.closed) + '% of ' + s.closed : ''}</td></tr>`).join('')}</table><p class="muted small">RFIs and submittal reviews, by the company Procore shows as holding each one. Working Days past the date required.</p>` : ''}
    ${G.map(g => { const on = OPEN[g.k] ?? (g.k !== 'ciBare' && g.rows.length <= 12); return `<h3 class="pch click" data-g="${g.k}">${on ? '▾' : '▸'} ${esc(g.title)} <b>${g.rows.length}</b></h3>${on && g.rows.length ? `<p class="muted small">${esc(g.why)}</p><table class="ftable"><tr><th>Ref</th><th>Subject</th><th>With</th><th class="hm">Raised</th><th>Position</th></tr>${g.rows.map(r => `<tr class="click" data-id="${esc(r.item.id)}"><td><b>${esc(r.item.ref)}</b>${link(r.item)}</td><td>${esc(r.item.subject || '')}</td><td>${esc(r.with)}</td><td class="hm">${r.item.raised ? esc(nzDate(r.item.raised)) : ''}</td><td>${esc(r.note.replace(/\d{4}-\d{2}-\d{2}/g, d => nzDate(d)))}</td></tr>`).join('')}</table>` : ''}`; }).join('')}`);
  wire();
  document.querySelectorAll('.pch[data-g]').forEach(h => h.onclick = () => { const g = G.find(x => x.k === h.dataset.g); OPEN[g.k] = !(OPEN[g.k] ?? (g.k !== 'ciBare' && g.rows.length <= 12)); pcView(); });
  document.querySelectorAll('#cBody tr[data-id]').forEach(r => r.onclick = e => { if (e.target.closest('a')) return; openTrail(L.find(x => x.id === r.dataset.id)); });
  $('pcTidy').onclick = () => outBox('Procore tidy-up list', tidyText(G), 'Housekeeping to do in Procore, from the last pull. Nothing here has been changed in Procore.');
}
function wire() { $('pcImp').onclick = () => $('pcFile').click(); $('pcFile').onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (f) { await importMirror(f); view(); } }; }

export function tidyText(G) {
  const pick = ['ciDraft', 'rfiClose', 'canClose', 'canNoCi', 'vpsNoCi'];
  return G.filter(g => pick.includes(g.k) && g.rows.length).map(g => `${g.title.toUpperCase()} (${g.rows.length})\n${g.rows.map((r, k) => `${k + 1}. ${r.item.ref}: ${r.item.subject}${r.note ? '. ' + r.note : ''}`).join('\n')}`).join('\n\n') || 'Nothing to tidy from the last pull.';
}

// One item with everything linked to it, in the order advice, instruction, price
export function openTrail(i) {
  if (!i) return; const L = mirrored(), T = trail(i, L), s = infoState(i);
  const line = x => `<tr><td><b>${esc(x.ref)}</b>${link(x)}</td><td>${esc(x.subject || '')}</td><td>${esc(x.owner || '')}</td><td>${st(x.status, x.status === 'Open' ? 'info' : x.status === 'Draft' ? 'warn' : 'grey')}</td></tr>`;
  modal(`<h3>${esc(i.ref)} ${esc(i.subject || '')}</h3>
    <p class="small">${st(i.status, i.status === 'Open' ? 'info' : i.status === 'Draft' ? 'warn' : 'grey')} ${s.open && isOwed(i) && s.txt ? st(s.txt, s.cls) : ''} ${i.owner ? `Held by <b>${esc(i.owner)}</b>${i.person ? ' (' + esc(i.person) + ')' : ''}. ` : ''}${i.raised ? 'Raised ' + esc(nzDate(i.raised)) + '. ' : ''}${needOf(i) ? 'Required ' + esc(nzDate(needOf(i))) + '. ' : ''}${i.replies ? `${i.replies} response${i.replies === 1 ? '' : 's'}, the last from ${esc(i.lastBy || '')}${i.lastAt ? ' on ' + esc(nzDate(i.lastAt)) : ''}. ` : ''}</p>
    ${i.reviews ? `<p class="small"><b>Reviewers:</b> ${esc(i.reviews)}</p>` : ''}${i.closeNote ? `<p class="small">${st(i.closeNote, 'info')}</p>` : ''}
    ${T.length ? `<table class="ftable"><tr><th>Linked</th><th>Subject</th><th>Held by</th><th>Status</th></tr>${T.map(line).join('')}</table>` : '<p class="muted small">Nothing is linked to this item in Procore.</p>'}
    <div class="sbact">${i.url ? `<a class="btn2 go" href="${esc(i.url)}" target="_blank" rel="noopener">Open in Procore</a>` : ''}<button class="btn2" id="pcShut">Close</button></div>`, true);
  $('pcShut').onclick = closeModal;
}
