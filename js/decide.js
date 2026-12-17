// The client decision page. Each decision the client has to make, with its options, what each costs and does to the
// programme, the date it is needed by and the project team's recommendation. The client approves an option, declines, or asks
// a question in the app, and the answer is kept with their name and the time. Admins publish a request from a decision in the
// Contract section (contract.js) and record the answer back into that register, from where it reaches the PCG report.
// Kept in the project's "decide" collection: admins write; the client's team reads, answers and asks (firestore.rules).
import { S, can } from './state.js';
import { $, esc, toast, modal, closeModal, busy, confirmBox, todayISO, nzDate, nzDT, dayOf } from './util.js';
import { addWD, wdBetween } from './workdays.js';
import { gsCall, helperVersion } from './sheetsync.js';

export const COLL = 'decide';
export const list = () => (S.fm && S.fm.decide) || [];
const docOf = id => list().find(x => x.id === id) || null;
const me = () => String((S.user && S.user.email) || '').toLowerCase();
const today = () => todayISO();
const money = v => v === '' || v == null || isNaN(+v) ? '' : (+v < 0 ? '−$' : '$') + Math.abs(Math.round(+v)).toLocaleString('en-NZ');
const signed = v => v === '' || v == null || isNaN(+v) ? 'Not stated' : +v === 0 ? 'Nil' : (+v > 0 ? '+' : '') + money(v).replace('−', '−');
const days = v => v === '' || v == null || isNaN(+v) ? 'Not stated' : +v === 0 ? 'Nil' : `${+v > 0 ? '+' : '−'}${Math.abs(+v)} working day${Math.abs(+v) === 1 ? '' : 's'}`;
const st = (txt, cls) => `<span class="st st-${cls}">${esc(txt)}</span>`;
const paras = t => String(t || '').split(/\n\s*\n/).map(p => p.trim()).filter(Boolean).map(p => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`).join('');
const safeUrl = u => /^https?:\/\//i.test(u || '') ? u : '';
const left = x => x.decideBy ? wdBetween(today(), x.decideBy, { region: x.region || 'Auckland / Northland' }) : null;
const clients = () => { const p = S.project || {}, info = p.memberInfo || {}; return Object.entries(p.members || {}).filter(([, r]) => r === 'client').map(([u]) => ({ email: String((info[u] || {}).email || '').toLowerCase(), name: (info[u] || {}).name || '' })).filter(c => c.email); };
// anyone in the client's team, or only the people named; naming people grants by email address, so that address must be confirmed
export const mayAnswer = x => can.client() && x.status === 'Open' && (!(x.approvers || []).length || ((x.approvers || []).includes(me()) && (S.store.verified !== false || S.viewAs)));
const unconfirmed = x => can.client() && x.status === 'Open' && (x.approvers || []).includes(me()) && !mayAnswer(x);
export const isOn = () => !!(S.project && S.project.decideOn);
export const openCount = () => list().filter(x => x.status === 'Open').length;
const lastClientQ = x => { const T = x.thread || [], i = T.map(t => t.role).lastIndexOf('client'); return i >= 0 && !T.slice(i + 1).some(t => t.role === 'admin') ? T[i] : null; };
const choiceOf = x => (x.options || []).find(o => o.k === (x.answer || {}).choice);
const answerTxt = (x, short) => { const a = x.answer; if (!a) return ''; const o = choiceOf(x), what = x.status === 'Approved' ? `${short ? 'Option' : 'Approved option'} ${a.choice}${o ? ' (' + o.label + ')' : ''}` : short ? 'All options declined' : 'Declined';
  return `${what} by ${a.name || a.by}, ${nzDT(a.at)}${a.note ? `. “${a.note}”` : ''}`; };

/* ---------------------------------------------------------------- in the Contract section's decision editor */
export function decBlock(d) {
  const x = docOf(d.id);
  if (!x) return `<div class="cbox" id="dcBlk"><div class="cclk">${st('Client', 'grey')} Not on the client decision page. <button class="btn2 sm go" id="dcAsk">Ask the client to decide in the app</button></div><p class="muted small" style="margin:4px 0 0">Sets out the options, cost and time effect, the decide-by date and your recommendation; the client approves, declines or asks a question, and the answer is recorded with their name and the time. Save any changes to this decision first.</p></div>`;
  const q = lastClientQ(x), L = left(x);
  const head = x.status === 'Open' ? `${st('Waiting for the client', L != null && L < 0 ? 'bad' : 'warn')} Decide by ${esc(nzDate(x.decideBy))}${L != null ? ` (${L < 0 ? -L + ' working days ago' : L + ' working days left'})` : ''}. Published ${esc(nzDate(x.published))}.`
    : x.status === 'Withdrawn' ? `${st('Withdrawn', 'grey')} Taken off the client's page.` : `${st(x.status === 'Approved' ? 'Client approved' : 'Client declined', x.status === 'Approved' ? 'ok' : 'bad')} ${esc(answerTxt(x, true))}.${x.recorded ? ` Recorded in the register ${esc(nzDate(x.recorded))}.` : ''}`;
  return `<div class="cbox" id="dcBlk"><div class="cclk">${head}</div>${q ? `<div class="cclk">${st('Question', 'warn')} ${esc(q.name || q.by)}, ${esc(nzDT(q.at))}: ${esc(q.txt)}</div>` : ''}
    <p style="margin:6px 0 0">${x.answer && !x.recorded ? '<button class="btn2 sm go" id="dcRec">Record the answer in this register</button> ' : ''}<button class="btn2 sm" id="dcEdit">${x.status === 'Open' ? 'Edit the request' : 'Ask again'}</button> <button class="btn2 sm" id="dcOpen">Open the decision page</button></p></div>`;
}
export function wireBlock(d) {
  const x = docOf(d.id);
  if ($('dcAsk')) $('dcAsk').onclick = () => askDialog(d);
  if ($('dcEdit')) $('dcEdit').onclick = () => askDialog(d, x);
  if ($('dcOpen')) $('dcOpen').onclick = () => { closeModal(); import('./fm.js').then(m => m.setModule('decide')); };
  if ($('dcRec')) $('dcRec').onclick = () => record(x);
}

/* ---------------------------------------------------------------- publishing a request (admins) */
export async function askDialog(d, x) {
  const C = await import('./contract.js'), c = C.cfg(), src = x || d.ask || {}, again = !!(x && x.status !== 'Open');
  let opts = (src.options || []).length ? src.options.map(o => ({ ...o })) : [{ k: 'A', label: '', detail: '', cost: '', time: '' }, { k: 'B', label: '', detail: '', cost: '', time: '' }];
  const CL = clients(), appr = new Set(src.approvers || []);
  const optRows = () => opts.map((o, i) => `<tr data-i="${i}"><td><b>${o.k}</b></td><td><input data-f="label" value="${esc(o.label)}" placeholder="Short name"><textarea data-f="detail" rows="2" placeholder="What it involves">${esc(o.detail)}</textarea></td><td><input data-f="cost" type="number" value="${esc(o.cost)}" placeholder="$ +/-"></td><td><input data-f="time" type="number" value="${esc(o.time)}" placeholder="WD +/-"></td><td>${opts.length > 2 ? `<button class="btn2 sm" data-rm="${i}" title="Remove">✕</button>` : ''}</td></tr>`).join('');
  modal(`<h2>${again ? 'Ask again: ' : 'Ask the client to decide: '}${esc(d.ref || '')}</h2>
    ${again ? `<p class="small">${st(x.status, 'grey')} ${esc(answerTxt(x) || '')}. Publishing again keeps that answer in the record and opens the request for a new answer.</p>` : ''}
    <div class="grid"><label class="f full">Title<input id="aqT" value="${esc(src.title || String(d.text || '').split('\n')[0].slice(0, 120))}"></label>
    <label class="f full">What needs deciding, and why now<textarea id="aqB" rows="4" placeholder="Plain words for the client: the matter, what happens if it is not decided by the date, anything they should know.">${esc(src.background || '')}</textarea></label>
    <label class="f">Decide by<input type="date" id="aqD" value="${esc(src.decideBy || d.due || addWD(today(), 7, { region: c.region }))}"></label></div>
    <h3 class="sec">Options</h3><p class="muted small">Cost: the change to the cost, a saving as a minus. Time: the effect on the programme in working days. Leave blank if not known.</p>
    <table class="ftable copts"><tr><th></th><th>Option</th><th>Cost ($)</th><th>Time (WD)</th><th></th></tr><tbody id="aqO">${optRows()}</tbody></table><p><button class="btn2 sm" id="aqAdd">+ Option</button></p>
    <div class="grid"><label class="f">Recommended option<select id="aqR"></select></label><label class="f full">Why<textarea id="aqW" rows="2">${esc(src.recWhy || '')}</textarea></label>
    <label class="f full">Links (one per line: label | https://…)<textarea id="aqL" rows="2" placeholder="Drawing SK010 Rev B | https://…">${esc((src.links || []).map(l => `${l.label} | ${l.url}`).join('\n'))}</textarea></label></div>
    <h3 class="sec">Who can approve</h3>${CL.length ? `<p class="cser">${CL.map(p => `<label><input type="checkbox" data-ap="${esc(p.email)}" ${appr.has(p.email) ? 'checked' : ''}> ${esc(p.name || p.email)}</label>`).join(' ')}</p><p class="muted small">None ticked: anyone in the client's team on this project can answer. Everyone in the team can see it and ask questions.</p>`
      : '<p class="muted small"><b>No one has the client role on this project yet.</b> Invite the client\'s people in Users and access with the Client role, then they will see the request.</p>'}
    <div class="act"><button id="aqX">Cancel</button><button id="aqDraft">Save as draft</button><button class="go" id="aqGo">${x && x.status === 'Open' ? 'Save changes' : 'Publish to the client'}</button></div>`, true);
  const recSel = () => { const v = $('aqR').value || src.rec || ''; $('aqR').innerHTML = `<option value="">No recommendation</option>${opts.map(o => `<option value="${o.k}" ${o.k === v ? 'selected' : ''}>${o.k}${o.label ? ': ' + esc(o.label) : ''}</option>`).join('')}`; };
  const grab = () => { document.querySelectorAll('#aqO tr[data-i]').forEach(r => { const o = opts[+r.dataset.i]; r.querySelectorAll('[data-f]').forEach(e => { o[e.dataset.f] = e.dataset.f === 'cost' || e.dataset.f === 'time' ? (e.value === '' ? '' : +e.value) : e.value.trim(); }); }); };
  const redraw = () => { $('aqO').innerHTML = optRows(); wire(); recSel(); };
  const wire = () => { document.querySelectorAll('#aqO [data-rm]').forEach(b => b.onclick = () => { grab(); opts.splice(+b.dataset.rm, 1); opts.forEach((o, i) => o.k = String.fromCharCode(65 + i)); redraw(); });
    document.querySelectorAll('#aqO [data-f="label"]').forEach(e => e.oninput = () => { grab(); recSel(); }); };
  wire(); recSel();
  $('aqAdd').onclick = () => { grab(); if (opts.length >= 6) return toast('Six options at most'); opts.push({ k: String.fromCharCode(65 + opts.length), label: '', detail: '', cost: '', time: '' }); redraw(); };
  $('aqX').onclick = closeModal;
  const read = () => { grab(); return { title: $('aqT').value.trim(), background: $('aqB').value.trim(), decideBy: $('aqD').value, options: opts.filter(o => o.label || o.detail), rec: $('aqR').value, recWhy: $('aqW').value.trim(),
    links: $('aqL').value.split('\n').map(l => { const k = l.lastIndexOf('|'), u = (k >= 0 ? l.slice(k + 1) : l).trim(); return { label: (k >= 0 ? l.slice(0, k) : u).trim() || u, url: u }; }).filter(l => safeUrl(l.url)),
    approvers: [...document.querySelectorAll('[data-ap]')].filter(e => e.checked).map(e => e.dataset.ap) }; };
  $('aqDraft').onclick = async () => { const a = read(); try { await C.save({ ...d, ask: a }); closeModal(); toast('Draft kept with the decision. It is not on the client\'s page yet.'); } catch (e) { toast('Could not save: ' + e.message, 6000); } };
  $('aqGo').onclick = async () => {
    const a = read(); if (!a.title) return toast('Give it a title'); if (a.options.length < 1) return toast('Set out at least one option'); if (!a.decideBy) return toast('Set the date it is needed by');
    if (a.options.some(o => !o.label)) return toast('Give each option a short name');
    const now = new Date().toISOString(), prev = x || {}, rounds = again && x.answer ? [...(x.rounds || []), { answer: x.answer, status: x.status, options: x.options, rec: x.rec, recorded: x.recorded || '', closed: now }] : (prev.rounds || []);
    const doc = { id: d.id, decId: d.id, ref: d.ref || '', ...a, region: c.region, status: again ? 'Open' : (prev.status || 'Open'), answer: again ? null : (prev.answer || null), thread: prev.thread || [], rounds,
      recorded: again ? '' : (prev.recorded || ''), published: again || !prev.published ? now : prev.published, publishedBy: me(), project: S.project.name || '', updated: now, updatedBy: me() };
    const b = busy('Publishing…');
    try { await S.store.saveItem(S.project.id, COLL, doc); await C.save({ ...d, ask: a, asked: today(), due: a.decideBy || d.due });
      if (!isOn()) { await S.store.updateProject(S.project.id, { decideOn: true }); S.project.decideOn = true; const btn = document.querySelector('#modbar button[data-m="decide"]'); if (btn) btn.hidden = false; }
      b.done(); closeModal(); toast(`${d.ref || 'Decision'} is on the client decision page`, 5000); }
    catch (e) { b.done(); toast('Could not publish: ' + e.message, 7000); }
  };
}

// The client's answer, recorded in the Contract section's decision register.
async function record(x) {
  const C = await import('./contract.js'), d = C.all().find(i => i.id === x.decId), a = x.answer; if (!a) return;
  if (!d) return toast('That decision is no longer in the register', 6000);
  const o = choiceOf(x), when = dayOf(a.at) || today(), n = { ...d };
  if (x.status === 'Approved') { if (d.stage === 'Awaiting decision') { n.stage = 'Decided'; n.stageOn = today(); } n.madeOn = when; n.madeBy = a.name || a.by; n.source = 'Client decision page';
    if (o && o.cost !== '' && o.cost != null && !isNaN(+o.cost)) n.value = money(o.cost); n.chosen = a.choice; }
  n.notes = (d.notes ? d.notes + '\n' : '') + `${nzDate(when)}: ${a.name || a.by} ${x.status === 'Approved' ? `approved option ${a.choice}${o ? ' (' + o.label + ')' : ''}` : 'declined the options'} on the client decision page${a.note ? `: ${a.note}` : ''}.`;
  n.log = [...(d.log || []), { d: today(), to: x.status === 'Approved' ? (n.stage !== d.stage ? n.stage : `Client approved option ${a.choice}`) : 'Declined by the client', by: me(), via: 'Client decision page' }];
  const b = busy('Recording…');
  try { await C.save(n); await S.store.patchItem(S.project.id, COLL, x.id, { recorded: new Date().toISOString(), updated: new Date().toISOString(), updatedBy: me() }); b.done(); closeModal(); toast(`${d.ref}: the client's answer is in the register`); }
  catch (e) { b.done(); toast('Could not record it: ' + e.message, 7000); }
}

// For the Contract section's This week list
export function running(R) {
  list().forEach(x => {
    const what = `${x.ref || ''} ${x.title || ''}`.trim(), base = { id: x.decId, what, tab: 'dec' };
    if (x.answer && !x.recorded) R.push({ ...base, txt: `${answerTxt(x)}. Record it in the register.`, due: '', cls: x.status === 'Declined' ? 'bad' : 'warn', who: 'You' });
    if (x.status !== 'Open') return;
    const q = lastClientQ(x); if (q) R.push({ ...base, txt: `The client asked: “${String(q.txt).slice(0, 140)}”`, due: '', cls: 'warn', who: 'You' });
    const L = left(x); if (L != null && L <= 3) R.push({ ...base, txt: L < 0 ? `Needed by ${nzDate(x.decideBy)}; the client has not answered on the decision page.` : `Client decision due ${nzDate(x.decideBy)}.`, due: x.decideBy, cls: L < 0 ? 'bad' : 'warn', who: 'Client' });
  });
}

/* ---------------------------------------------------------------- the decision page (client's team and admins) */
let SHOW = 'open';
export function view() {
  const el = $('fmView'), admin = can.admin(), L = list().filter(x => admin || x.status !== 'Withdrawn');
  const open = L.filter(x => x.status === 'Open').sort((a, b) => String(a.decideBy || '9').localeCompare(String(b.decideBy || '9'))), done = L.filter(x => x.status !== 'Open').sort((a, b) => String((b.answer || {}).at || b.updated || '').localeCompare(String((a.answer || {}).at || a.updated || '')));
  const shown = SHOW === 'open' ? open : done;
  el.innerHTML = `<div class="fbar"><h2>Decisions</h2><div class="ctabs"><button data-s="open" class="${SHOW === 'open' ? 'on' : ''}">Waiting${open.length ? ` <b>${open.length}</b>` : ''}</button><button data-s="done" class="${SHOW === 'done' ? 'on' : ''}">Answered${done.length ? ` <b>${done.length}</b>` : ''}</button></div></div>
    <p class="muted small">${admin ? 'What the client\'s team sees. Requests are published from a decision in the Contract section (Decisions tab); answers come back there to be recorded.' : 'Each item needs a decision from your team. The project team has set out the options, what each costs, its effect on the programme and what they recommend. Approve an option, decline, or ask a question: your answer is recorded with your name and the time.'}</p>
    ${shown.length ? shown.map(card).join('') : `<div class="empty2">${SHOW === 'open' ? 'No decisions are waiting.' : 'No decisions have been answered yet.'}</div>`}`;
  el.querySelectorAll('.ctabs [data-s]').forEach(b => b.onclick = () => { SHOW = b.dataset.s; view(); });
  el.querySelectorAll('[data-act]').forEach(b => b.onclick = () => act(b.dataset.act, docOf(b.dataset.id), b.dataset.k));
}
function card(x) {
  const L = left(x), rec = x.rec, admin = can.admin(), o = choiceOf(x);
  const due = x.status === 'Open' ? st(`Decide by ${nzDate(x.decideBy)}${L != null ? (L < 0 ? ` (${-L} working days ago)` : L === 0 ? ' (today)' : ` (${L} working day${L === 1 ? '' : 's'})`) : ''}`, L != null && L < 0 ? 'bad' : L != null && L <= 3 ? 'warn' : 'info')
    : x.status === 'Approved' ? st('Approved', 'ok') : x.status === 'Declined' ? st('Declined', 'bad') : st('Withdrawn', 'grey');
  return `<div class="dcard${x.status === 'Open' ? ' open' : ''}"><div class="dhead"><span><b>${esc(x.ref || '')}</b> ${esc(x.title || '')}</span>${due}</div>
    ${paras(x.background)}
    <table class="ftable dopts"><tr><th>Option</th><th>What it involves</th><th class="num">Cost</th><th class="num">Time</th></tr>${(x.options || []).map(p => `<tr class="${p.k === rec ? 'drec' : ''}${o && o.k === p.k ? ' dchose' : ''}"><td><b>${esc(p.k)}</b> ${esc(p.label)}${p.k === rec ? '<br><span class="st st-info">Recommended</span>' : ''}</td><td>${esc(p.detail || '').replace(/\n/g, '<br>')}</td><td class="num">${esc(signed(p.cost))}</td><td class="num">${esc(days(p.time))}</td></tr>`).join('')}</table>
    ${rec ? `<p><b>Recommendation: option ${esc(rec)}.</b> ${esc(x.recWhy || '')}</p>` : x.recWhy ? `<p>${esc(x.recWhy)}</p>` : ''}
    ${(x.links || []).length ? `<p class="small">${x.links.filter(l => safeUrl(l.url)).map(l => `<a href="${esc(l.url)}" target="_blank" rel="noopener">${esc(l.label)} ↗</a>`).join(' · ')}</p>` : ''}
    ${x.answer ? `<div class="dans ${x.status === 'Approved' ? 'ok' : 'bad'}">${esc(answerTxt(x))}${admin && x.recorded ? ` <span class="muted small">Recorded in the register ${esc(nzDate(x.recorded))}.</span>` : ''}</div>` : ''}
    ${(x.rounds || []).length ? `<p class="muted small">Earlier: ${x.rounds.map(r => `${esc(r.status)} ${r.answer ? 'by ' + esc(r.answer.name || r.answer.by) + ' ' + esc(nzDate(r.answer.at)) : ''}`).join(' · ')}</p>` : ''}
    ${(x.thread || []).length ? `<div class="dthr">${x.thread.map(t => `<div class="${t.role === 'admin' ? 'me' : ''}"><b>${esc(t.name || t.by)}</b> <span class="muted small">${esc(nzDT(t.at))}</span><br>${esc(t.txt).replace(/\n/g, '<br>')}</div>`).join('')}</div>` : ''}
    <p class="dbtns">${mayAnswer(x) ? (x.options || []).map(p => `<button class="btn2 ${p.k === rec ? 'go' : ''}" data-act="ok" data-k="${esc(p.k)}" data-id="${esc(x.id)}">Approve option ${esc(p.k)}</button>`).join('') + `<button class="btn2" data-act="no" data-id="${esc(x.id)}">Decline</button>` : ''}
      ${x.status === 'Open' && (can.client() || admin) ? `<button class="btn2" data-act="ask" data-id="${esc(x.id)}">${admin ? 'Reply' : 'Ask a question'}</button>` : ''}
      ${unconfirmed(x) ? '<span class="muted small">Confirm your email address to answer (use the link emailed to you when you signed up), then open this page again.</span>' : can.client() && x.status === 'Open' && !mayAnswer(x) ? '<span class="muted small">Someone else in your team approves this one. You can ask a question.</span>' : ''}
      ${admin ? `${x.answer && !x.recorded ? `<button class="btn2 go" data-act="rec" data-id="${esc(x.id)}">Record in the register</button>` : ''}<button class="btn2" data-act="edit" data-id="${esc(x.id)}">${x.status === 'Open' ? 'Edit' : 'Ask again'}</button>${x.status === 'Open' ? `<button class="btn2" data-act="mail" data-id="${esc(x.id)}">✉ Email the client</button><button class="btn2" data-act="wd" data-id="${esc(x.id)}">Withdraw</button>` : ''}` : ''}</p></div>`;
}
async function act(a, x, k) {
  if (!x) return;
  if (a === 'ok' || a === 'no') {
    const o = (x.options || []).find(p => p.k === k), ok = a === 'ok';
    modal(`<h2>${ok ? `Approve option ${esc(k)}` : 'Decline the options'}</h2><p><b>${esc(x.ref || '')} ${esc(x.title || '')}</b></p>
      ${ok ? `<p>Option ${esc(k)}: ${esc(o ? o.label : '')}. Cost ${esc(signed(o && o.cost))}; time ${esc(days(o && o.time))}.</p>` : '<p>The project team will be told, and will come back with what happens next.</p>'}
      <label class="f full">${ok ? 'Note (optional), for example a condition' : 'Why (so the team can respond)'}<textarea id="dnT" rows="3"></textarea></label>
      <p class="muted small">Recorded with your name (${esc(S.user.name || me())}) and the time. It cannot be changed afterwards from this page; ask the project team if it needs to be.</p>
      <div class="act"><button id="dnX">Cancel</button><button class="go" id="dnOk">${ok ? `Approve option ${esc(k)}` : 'Decline'}</button></div>`, true);
    $('dnX').onclick = closeModal;
    $('dnOk').onclick = async () => { const note = $('dnT').value.trim(); if (!ok && !note) return toast('Say why, so the team can respond');
      const now = new Date().toISOString(), answer = { choice: ok ? k : 'decline', label: ok && o ? o.label : '', note, by: me(), name: S.user.name || '', at: now };
      const b = busy('Recording your answer…');
      try { await S.store.patchItem(S.project.id, COLL, x.id, { answer, status: ok ? 'Approved' : 'Declined', updated: now, updatedBy: me() }); b.done(); closeModal(); toast(ok ? `Option ${k} approved. The project team has your answer.` : 'Declined. The project team has your answer.', 6000); }
      catch (e) { b.done(); toast('Could not record your answer: ' + e.message, 8000); } };
    return;
  }
  if (a === 'ask') {
    modal(`<h2>${can.admin() ? 'Reply' : 'Ask a question'}</h2><p><b>${esc(x.ref || '')} ${esc(x.title || '')}</b></p><label class="f full">${can.admin() ? 'Your reply' : 'Your question'}<textarea id="dqT" rows="4"></textarea></label><div class="act"><button id="dqX">Cancel</button><button class="go" id="dqOk">Send</button></div>`, true);
    $('dqX').onclick = closeModal;
    $('dqOk').onclick = async () => { const txt = $('dqT').value.trim(); if (!txt) return; const now = new Date().toISOString();
      try { await S.store.patchItem(S.project.id, COLL, x.id, { thread: [...(x.thread || []), { by: me(), name: S.user.name || '', at: now, txt, role: can.admin() ? 'admin' : 'client' }], updated: now, updatedBy: me() }); closeModal(); toast('Sent'); }
      catch (e) { toast('Could not send: ' + e.message, 8000); } };
    return;
  }
  if (a === 'rec') return record(x);
  if (a === 'edit') { const C = await import('./contract.js'), d = C.all().find(i => i.id === x.decId); if (!d) return toast('That decision is no longer in the Contract section', 6000); return askDialog(d, x); }
  if (a === 'wd') { if (!(await confirmBox(`Take ${x.ref || 'this request'} off the client's page? The record stays here.`, 'Withdraw'))) return;
    const now = new Date().toISOString(); try { await S.store.patchItem(S.project.id, COLL, x.id, { status: 'Withdrawn', updated: now, updatedBy: me() }); toast('Withdrawn'); } catch (e) { toast('Could not withdraw: ' + e.message, 7000); } return; }
  if (a === 'mail') {
    const to = ((x.approvers || []).length ? x.approvers : clients().map(c => c.email)).slice(0, 5); if (!to.length) return toast('No one has the client role on this project yet', 6000);
    try { if ((await helperVersion()) < 3) return toast('The Google helper needs updating before it can send email', 7000); } catch (e) { return toast('The Google helper is not set up for this project', 7000); }
    if (!(await confirmBox(`Email ${to.join(', ')} that ${x.ref || 'a decision'} (${x.title}) needs their decision by ${nzDate(x.decideBy)}, with a link to the decision page?`, 'Send the email'))) return;
    const url = location.origin + location.pathname, html = `<div style="font:14px Arial;color:#1d2733;max-width:600px"><p>Kia ora,</p><p>${esc(S.user.name || 'The project team')} has asked for a decision on <b>${esc(S.project.name || '')}</b>:</p><p style="font-size:16px"><b>${esc(x.ref || '')} ${esc(x.title || '')}</b><br>Needed by ${esc(nzDate(x.decideBy))}</p><p>The options, what each costs, its effect on the programme and the team's recommendation are on the decision page. You can approve an option, decline or ask a question there.</p><p><a href="${esc(url)}" style="display:inline-block;background:#011c35;color:#fff;padding:10px 16px;border-radius:6px;text-decoration:none">Open Resero Site</a></p><p style="color:#556;font-size:12px">Then choose Decisions. Sent by Resero Site for ${esc(S.project.name || '')}.</p></div>`;
    const b = busy('Sending…'); try { await gsCall('mail', { to, subject: `Decision needed by ${nzDate(x.decideBy)}: ${x.ref || ''} ${x.title || ''}`.slice(0, 200), html, replyTo: me() }); b.done(); toast('Email sent to ' + to.length + (to.length === 1 ? ' person' : ' people')); } catch (e) { b.done(); toast('Could not send: ' + e.message, 8000); }
  }
}
// a line for the dashboard: decisions waiting on the client's team
export function dashNote() {
  if (!isOn() || !(can.client() || can.admin())) return '';
  const W = list().filter(x => x.status === 'Open'), mine = W.filter(mayAnswer), late = W.filter(x => (left(x) ?? 1) < 0);
  if (!W.length) return '';
  return `<div class="fmwarn"><span><b>${W.length} decision${W.length === 1 ? '' : 's'} waiting for ${can.client() ? 'your team' : 'the client'}</b>${late.length ? `, ${late.length} past the date needed` : ''}.${can.client() && mine.length ? ` ${mine.length === W.length ? 'You can answer' : mine.length + ' can be answered by you'} on the decision page.` : ''}</span><button class="btn2 go sm" id="dDec">Open decisions</button></div>`;
}
