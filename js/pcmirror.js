// Procore mirror: turns one read-only pull of a project's Procore records (RFIs, submittals and every correspondence
// type, with the links between them) into information items for the Contract section, and finds the gaps in the trail.
// No screen code here, so it can be tested on its own. The pull file has schema "resero-procore-mirror/1":
//   { pulled, host, project, items: [{ id, src, kind, no, title, status, created, issued, due, closed, by, to[], bic[], ... }],
//     links: [{ a, b }], people: [{ name, company }] }
export const SCHEMA = 'resero-procore-mirror/1';
const CAN = 'CAN (consultant advice note)', SHOP = 'Shop drawing review';
const OURS = /Matt Wickham|Resero/i, C3 = /C3 Construction/i;
const slug = s => String(s || '').replace(/\W+/g, '_');
// "Tony Ross (Company)" -> { person, co }
export const who = v => { const s = String(v || '').trim(), m = /^(.*?)\s*\(([^)]*)\)\s*$/.exec(s); return { person: (m ? m[1] : s).trim(), co: m ? m[2].trim() : '' }; };
const first = (list, skipOurs) => { const L = (list || []).map(who); return (skipOurs && L.find(x => x.co && !OURS.test(x.co))) || L[0] || { person: '', co: '' }; };
const st = s => /^draft/i.test(s) ? 'Draft' : /^closed/i.test(s) ? 'Closed' : 'Open';
export const isMirror = j => !!(j && j.schema === SCHEMA && Array.isArray(j.items));

// What each Procore correspondence type becomes here: [short kind, reference, id]
function generic(x) {
  const k = x.kind || '', no = String(x.no || '').trim();
  if (/advi[cs]e note/i.test(k)) return ['CAN', no.replace(/^CA-WA-/, ''), 'cor-' + slug(no)];
  if (/^contract instruction/i.test(k)) return ['CI', 'CI ' + no, 'cor-ci-' + slug(no)];
  if (/variation price/i.test(k)) return ['VPS', 'VPS ' + no, 'cor-vps-' + slug(no)];
  if (/notice of delay/i.test(k)) return ['NOD', no, 'cor-' + slug(no)];
  if (/payment claim/i.test(k)) return null;                       // the payment record sits with the QS, not in the information register
  return [k, no, 'cor-' + slug(no)];
}

export function toItems(m) {
  const host = m.host || 'https://us02.procore.com', P = m.project, coOf = Object.fromEntries((m.people || []).map(p => [p.name, p.company || '']));
  const out = [], idOf = {};
  for (const x of m.items) {
    let i = null;
    if (x.src === 'rfi') { if (x.current === false) continue;
      const open = st(x.status) !== 'Closed', h = open ? first(x.bic && x.bic.length ? x.bic : x.to) : first(x.to, true), last = (x.answers || [])[x.answers.length - 1];
      i = { id: 'rfi-' + slug(x.no), kind: 'info', type: 'RFI', ref: 'RFI ' + x.no, subject: x.title, status: st(x.draft ? 'draft' : x.status), owner: h.co || h.person, person: h.co ? h.person : '', raised: x.initiated || x.created, due: x.due, answered: open ? '' : x.closed || x.updated,
        raisedBy: who(x.by).person, pcKind: 'RFI', url: `${host}/${P}/project/rfi/show/${x.id}`, replies: (x.answers || []).length, lastBy: last ? last.by : '', lastAt: last ? last.at : '', src: 'Procore' }; }
    else if (x.src === 'submittal') {
      const revs = (x.approvers || []).map(a => ({ person: who(a.by).person, co: who(a.by).co || coOf[who(a.by).person] || '', resp: a.response || 'Pending', on: a.returned || '' })).filter(r => !(C3.test(r.co) || OURS.test(r.co)) || !/^(Pending|Submitted)$/.test(r.resp));
      const open = st(x.status) !== 'Closed', wait = revs.filter(r => /^Pending/i.test(r.resp)), done = revs.filter(r => r.on).map(r => r.on).sort(), bic = first(x.bic); if (!bic.co) bic.co = coOf[bic.person] || '';
      const owner = open ? (wait.length ? [...new Set(wait.map(r => r.co || r.person))].join(', ') : bic.co || bic.person || who(x.contractor).person || 'C3 Construction') : (revs[0] && revs[0].co) || '';
      i = { id: 'sub-' + slug(String(x.no).trim() + '-' + String(x.title || '').trim().slice(0, 20) + '-r' + x.rev), kind: 'info', type: SHOP, ref: `SUB ${x.no.length > 18 ? x.no.slice(0, 18) + '…' : x.no}${x.rev ? ' Rev ' + x.rev : ''}`, num: x.no, rev: x.rev, subject: String(x.title || '').trim(), status: open ? 'Open' : 'Closed', owner, person: open ? wait.map(r => r.person).join(', ') : '',
        raised: ((x.approvers || []).map(a => a.sent).filter(Boolean).sort()[0]) || x.issued || x.created, due: x.due, answered: open ? '' : done[done.length - 1] || x.closed || x.updated, reviews: revs.map(r => `${r.person}${r.co ? ' (' + r.co + ')' : ''}: ${r.resp}${r.on ? ', ' + r.on : ''}`).join('; '), noFlow: !(x.approvers || []).length,
        pcKind: 'Submittal', url: `${host}/${P}/project/submittal_logs/${x.id}`, src: 'Procore submittals' }; }
    else { const g = generic(x); if (!g) continue;
      const by = who(x.by), to = first(x.to, true), held = g[0] === 'CAN' || g[0] === 'NOD' ? by : to.person ? to : by;
      i = { id: g[2], kind: 'info', type: g[0] === 'CAN' ? CAN : 'Other', ref: g[1], subject: x.title, status: st(x.status), owner: held.co || held.person, person: held.co ? held.person : '', raised: x.issued || x.created, due: x.due, answered: st(x.status) === 'Closed' ? x.closed || x.updated : '',
        raisedBy: by.person, assignees: (x.to || []).join(', '), pcKind: g[0], url: `${host}/${P}/project/generic_tools/show/${x.id}?tool_id=${x.tool}`, src: 'Procore' }; }
    idOf[x.id] = i.id; i.pcId = x.id; i.links = []; out.push(i);
  }
  // a submittal revision that a later one replaces, or that every reviewer has answered, can be closed in Procore
  const order = v => /^\d+$/.test(v) ? +v : v ? String(v).toUpperCase().charCodeAt(0) - 64 : -1, subs = out.filter(i => i.type === SHOP);
  subs.forEach(i => { if (i.status !== 'Open') return; const later = subs.filter(x => x.num === i.num && String(x.subject).trim().toLowerCase() === String(i.subject).trim().toLowerCase() && order(x.rev) > order(i.rev)).sort((a, b) => order(b.rev) - order(a.rev))[0];
    if (later) i.closeNote = `Replaced by Rev ${later.rev}: can be closed`;
    else if (!i.noFlow && !/Pending/i.test(i.reviews)) i.closeNote = 'Every reviewer has responded: can be closed';
    else if (/Revise and resubmit/i.test(i.reviews)) i.closeNote = 'Returned "Revise and resubmit": close it and ask for the next revision';
    else if (i.noFlow) i.closeNote = 'No review workflow set up in Procore'; });
  // links are kept on both ends, whichever end Procore recorded them on
  const byId = Object.fromEntries(out.map(i => [i.id, i])), add = (a, b) => { if (a && b && a !== b && byId[a] && !byId[a].links.includes(b)) byId[a].links.push(b); };
  (m.links || []).forEach(l => { add(idOf[l.a], idOf[l.b]); add(idOf[l.b], idOf[l.a]); });
  out.forEach(i => i.links.sort());
  return out;
}

// Where the trail between advice, instruction and price is broken or can be tidied. Each entry: { k, title, why, rows: [{ item, note, with }] }
export function gaps(list, today) {
  const L = list.filter(i => i.pcKind), byId = Object.fromEntries(L.map(i => [i.id, i])), open = i => i.status === 'Open', linked = (i, k) => (i.links || []).map(id => byId[id]).filter(x => x && x.pcKind === k);
  const issued = c => c.status !== 'Draft', refs = a => a.map(x => x.ref).join(', '), age = i => i.raised && today ? Math.round((new Date(today) - new Date(i.raised)) / 864e5) : null;
  const of = k => L.filter(i => i.pcKind === k), row = (item, note, w) => ({ item, note, with: w || item.owner || '' });
  const G = [];
  G.push({ k: 'ciDraft', title: 'Instructions drafted, not yet issued', why: 'These CIs are still Draft in Procore. The contractor has not received them.', rows: of('CI').filter(c => c.status === 'Draft').map(c => row(c, c.due ? 'Due ' + c.due : '', 'Resero')) });
  G.push({ k: 'rfiClose', title: 'Open RFIs already covered by an issued CI', why: 'An issued CI is linked. Post the CI reference as the response and close the RFI.', rows: of('RFI').filter(open).map(r => [r, linked(r, 'CI').filter(issued)]).filter(x => x[1].length).map(x => row(x[0], 'Covered by ' + refs(x[1]), 'Resero')) });
  G.push({ k: 'canClose', title: 'Open CANs already covered by an issued CI', why: 'The advice has been instructed. The CAN can be closed.', rows: of('CAN').filter(open).map(c => [c, linked(c, 'CI').filter(issued)]).filter(x => x[1].length).map(x => row(x[0], 'Covered by ' + refs(x[1]), 'Resero')) });
  G.push({ k: 'canNoCi', title: 'Consultant advice with no instruction', why: 'These CANs are open and no CI is linked. Each needs a CI, or to be closed as information only.', rows: of('CAN').filter(c => open(c) && !linked(c, 'CI').length).map(c => row(c, age(c) != null ? `Issued ${age(c)} days ago` : '', 'Resero')) });
  G.push({ k: 'vpsNoCi', title: 'Prices submitted with no instruction on record', why: 'These variation price submissions are open and no CI is linked. Either the instruction is missing or the link is.', rows: of('VPS').filter(v => open(v) && !linked(v, 'CI').length).map(v => row(v, [refs(linked(v, 'CAN')), refs(linked(v, 'RFI'))].filter(Boolean).join(', ') ? 'Linked to ' + [refs(linked(v, 'CAN')), refs(linked(v, 'RFI'))].filter(Boolean).join(', ') : 'Nothing linked')) });
  G.push({ k: 'vpsOpen', title: 'Instructed and priced, awaiting assessment', why: 'A CI is linked and the price submission is still open in Procore. It is waiting on the assessment being posted and the item closed.', rows: of('VPS').filter(v => open(v) && linked(v, 'CI').length).map(v => row(v, 'Under ' + refs(linked(v, 'CI')) + (v.due && today && v.due < today ? `. Due ${v.due}` : ''))) });
  G.push({ k: 'ciBare', title: 'Issued CIs with nothing linked', why: 'No RFI, CAN or price submission is linked, so the trail cannot be followed from either end.', rows: of('CI').filter(c => issued(c) && !(c.links || []).length).map(c => row(c, c.status)) });
  return G;
}
// The chain around one item: itself, then everything linked, in the order advice -> instruction -> price
export function trail(item, list) {
  const byId = Object.fromEntries(list.map(i => [i.id, i])), rank = { RFI: 0, CAN: 1, Submittal: 2, CI: 3, VPS: 4, NOD: 5 };
  return (item.links || []).map(id => byId[id]).filter(Boolean).sort((a, b) => (rank[a.pcKind] ?? 9) - (rank[b.pcKind] ?? 9) || String(a.ref).localeCompare(String(b.ref), undefined, { numeric: true }));
}
