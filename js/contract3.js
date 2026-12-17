// Contract section, third part: the registers a client asks about first.
//   Risks            the top risks, rated, owned and reviewed; the PCG report's risk table is this register (regsync.js)
//   Payment claims   each claim with its payment schedule and payment deadlines under the contract and the
//                    Construction Contracts Act 2002 (payclock.js)
//   Cost             contract sum, approved and pending variations, contingency and forecast final cost, month by month
// Admins only, like the rest of the section (see contract.js and firestore.rules).
import { S } from './state.js';
import { $, esc, toast, modal, closeModal, busy, confirmBox, uid, todayISO, nzDate, natural } from './util.js';
import { COLL, all, of, cfg, save, nextRef, editor, body, st, outBox, plus, gap, money, W, wdc, rowClick, F, view, num } from './contract.js';
import { RISK_ST, RATINGS, riskLabel } from './regsync.js';
import { payClocks, payDates, payStatus, payLive, periods, amountDue, costSummary, LINE_TYPES } from './payclock.js';
import { isMirror } from './pcmirror.js';

const today = () => todayISO();
const one = t => String(t || '').split('\n').map(x => x.trim()).filter(Boolean)[0] || '';

/* ---------------------------------------------------------------- owners: one list to pick from */
// The people and companies already named on the project, so an owner is picked rather than typed differently each time.
export function owners() {
  const c = cfg(), out = new Set(), add = v => String(v || '').split(/\s*[\/,&]\s*|\s+and\s+/).map(x => x.trim()).filter(x => x && x.length < 50).forEach(x => out.add(x));
  Object.values((S.project && S.project.memberInfo) || {}).forEach(i => add(i.name)); [c.principal, c.contractor, c.ca, c.ic, c.designLead].forEach(add);
  all().forEach(i => { if (['action', 'decision', 'risk'].includes(i.kind)) add(i.owner); });
  return [...out].sort(natural);
}

/* ---------------------------------------------------------------- risks */
export const riskLive = r => r.status !== 'Closed';
const RANK = { High: 0, Moderate: 1, Monitored: 2, Low: 3, '': 4 }, TRENDS = ['Rising', 'Steady', 'Falling'];
const ratingCls = r => r.status === 'Closed' ? 'grey' : r.status === 'Managed' ? 'ok' : { High: 'bad', Moderate: 'warn', Low: 'ok', Monitored: 'info' }[r.rating] || 'grey';
const reviewLate = r => riskLive(r) && r.review && r.review < today();
export const riskOrder = (a, b) => (riskLive(b) - riskLive(a)) || (a.status === 'Managed') - (b.status === 'Managed') || (RANK[a.rating || ''] - RANK[b.rating || '']) || natural(a.ref || '', b.ref || '');
export function riskView() {
  const A = of('risk'), q = F.q.toLowerCase(), L = A.filter(r => (F.show === 'all' || riskLive(r)) && (!q || [r.ref, r.text, r.mitigation, r.owner].join(' ').toLowerCase().includes(q))).sort(riskOrder);
  const hi = A.filter(r => r.status === 'Active' && r.rating === 'High').length, late = A.filter(reviewLate).length;
  body(`<div class="fbar"><input type="search" id="cQ" placeholder="Search risks…" value="${esc(F.q)}"><select id="cShow"><option value="open">Live</option><option value="all" ${F.show === 'all' ? 'selected' : ''}>All</option></select><span style="flex:1"></span><button class="btn2 go" id="cNew">+ Risk</button><button class="btn2" id="cTxt">Risk register (text)</button></div>
    <p class="muted small">${A.filter(riskLive).length} live: ${hi} rated high${late ? `, ${late} past their review date` : ''}. The PCG report's Top Risks table is this register: a change here goes into the report the next time it is opened, and a change made in the report comes back here.</p>
    ${L.length ? `<table class="ftable"><tr><th>Ref</th><th>Risk and mitigation</th><th>Owner</th><th>Rating</th><th class="hm">Trend</th><th>Review</th></tr>${L.map(r => `<tr class="click" data-id="${esc(r.id)}"><td><b>${esc(r.ref || '')}</b></td><td>${esc(one(r.text))}${r.mitigation ? `<br><span class="muted small">${esc(one(r.mitigation).replace(/^[•\-*]\s*/, ''))}${String(r.mitigation).split('\n').filter(x => x.trim()).length > 1 ? ' …' : ''}</span>` : ''}</td><td>${esc(r.owner || '')}</td><td>${st(riskLabel(r).replace(/^Active – /, ''), ratingCls(r))}</td><td class="hm">${r.trend ? st(r.trend, r.trend === 'Rising' ? 'bad' : r.trend === 'Falling' ? 'ok' : 'grey') : ''}</td><td>${r.review ? (reviewLate(r) ? st(nzDate(r.review), 'bad') : esc(nzDate(r.review))) : st('No date', 'warn')}</td></tr>`).join('')}</table>`
    : `<div class="empty2">${A.length ? 'Nothing matches.' : 'No risks recorded yet. Add the top risks, or open the latest PCG report: its Top Risks table is brought in when the report is first linked.'}</div>`}`);
  $('cQ').oninput = e => { F.q = e.target.value; riskView(); $('cQ').focus(); $('cQ').setSelectionRange(F.q.length, F.q.length); };
  $('cShow').onchange = e => { F.show = e.target.value; view(); }; $('cNew').onclick = () => editRisk(null); rowClick('#cBody tr[data-id]', editRisk);
  $('cTxt').onclick = () => outBox('Risk register', riskText(L), 'Highest rated first. It follows the search and filter above.');
}
export function editRisk(r) {
  const isNew = !r; r = r ? { ...r } : { id: uid(), kind: 'risk', status: 'Active', rating: 'Moderate', raised: today(), review: plus(today(), 20), log: [] }; const was = riskLabel(r);
  const spec = [{ k: 'ref', l: 'Ref' }, { k: 'status', l: 'Status', t: 'sel', L: RISK_ST }, { k: 'text', l: 'Risk', t: 'ta', rows: 2 }, { k: 'mitigation', l: 'Mitigation (one point per line)', t: 'ta', rows: 4 },
    { k: 'rating', l: 'Rating', t: 'sel', L: RATINGS, blank: true }, { k: 'trend', l: 'Trend', t: 'sel', L: TRENDS, blank: true }, { k: 'owner', l: 'Owner (a named person)', dl: owners() }, { k: 'review', l: 'Next review', t: 'date' }, { k: 'cat', l: 'Workstream' }, { k: 'notes', l: 'Notes (not shown in the report)', t: 'ta', rows: 2 }];
  const hist = (r.log || []).length ? `<p class="muted small">${r.log.map(l => `${esc(nzDate(l.d))}: ${esc(l.from ? l.from + ' → ' : '')}${esc(l.to)}${l.via ? ' (' + esc(l.via) + ')' : ''}`).join(' · ')}</p>` : '';
  editor(isNew ? 'New risk' : `${r.ref} risk`, spec, r, isNew, hist, n => { if (!n.text) { toast('Say what the risk is'); return null; } if (!n.ref) n.ref = nextRef('risk', 'R');
    if (isNew || riskLabel(n) !== was) n.log = [...(r.log || []), { d: today(), from: isNew ? '' : was, to: riskLabel(n), by: S.user.email }]; return n; }, 'risk');
}
export function riskText(L = of('risk').filter(riskLive).sort(riskOrder)) {
  return `${S.project.name}: risk register, ${nzDate(today())}\n\n` + (L.map((r, i) => `${i + 1}. ${r.ref} ${one(r.text)} ${riskLabel(r)}.${r.owner ? ' Owner: ' + r.owner + '.' : ''}${r.trend ? ' ' + r.trend + '.' : ''}${r.review ? ' Review ' + nzDate(r.review) + '.' : ''}\n${String(r.mitigation || '').split('\n').map(x => x.trim()).filter(Boolean).map(x => '   ' + (/^[•\-*]/.test(x) ? x : '• ' + x)).join('\n')}`).join('\n') || 'No live risks.');
}

/* ---------------------------------------------------------------- payment claims */
const payCal = () => wdc();
export const clocksOf = x => payClocks(x, cfg(), payCal(), today());
const nextClock = x => clocksOf(x).filter(c => c.due).sort((a, b) => (a.left ?? 999) - (b.left ?? 999))[0];
const payOrder = (a, b) => natural(b.ref || '', a.ref || '');
export function payView() {
  const c = cfg(), P = periods(c), A = of('pay'), L = A.filter(x => F.show === 'all' || payLive(x) || clocksOf(x).some(k => k.cls === 'bad' || k.cls === 'warn')).sort(payOrder), CS = costSummary(c, of('vpr'), of('costline'), A);
  const wait = A.filter(x => payLive(x) && !x.schedOn).length, unpaid = A.filter(payLive).length;
  body(`<div class="fbar"><select id="cShow"><option value="open">Live, or needing attention</option><option value="all" ${F.show === 'all' ? 'selected' : ''}>All</option></select><span style="flex:1"></span><button class="btn2 go" id="cNew">+ Payment claim</button><button class="btn2" id="cImp">⬆ Claims from a Procore pull file</button><input type="file" id="cFile" accept=".json,application/json" hidden></div>
    <div class="kpis">${kpi(money(CS.certified), `Certified to date${CS.pctComplete != null && CS.adjusted ? ` · ${CS.pctComplete}% of the adjusted contract sum` : ''}`)}${kpi(money(CS.paid), 'Paid to date')}${kpi(wait, 'Claims waiting for a payment schedule')}${kpi(unpaid, 'Claims not yet paid')}</div>
    <p class="muted small">${esc(P.basis)}: ${P.prov ? `provisional payment schedule ${P.prov} working days after the claim is served, the Principal's deductions by ${P.ded}, ` : ''}payment schedule ${P.sched} and payment ${P.pay} working days after service. Working days leave out weekends, public holidays, the anniversary day and 24 December to 5 January. If no payment schedule is given in time, the claimed amount becomes payable in full (Construction Contracts Act 2002, s 22). Set the periods in Set-up.</p>
    ${L.length ? `<table class="ftable"><tr><th>Claim</th><th class="hm">Period</th><th>Served</th><th>Claimed</th><th>Payment schedule</th><th>Paid</th><th>Next</th></tr>${L.map(x => { const D = payDates(x, c, payCal()), k = nextClock(x), bad = clocksOf(x).find(y => y.cls === 'bad');
      return `<tr class="click" data-id="${esc(x.id)}"><td><b>${esc(x.ref || '')}</b>${x.qsRef ? `<br><span class="muted small">${esc(x.qsRef)}</span>` : ''}</td><td class="hm">${esc(x.period || '')}</td><td>${x.served ? esc(nzDate(x.served)) : st('Not recorded', 'warn')}</td><td>${x.claimed !== '' && x.claimed != null ? money(x.claimed) : ''}</td>
        <td>${x.schedOn ? `${money(x.scheduled)}<br><span class="muted small">${esc(nzDate(x.schedOn))}</span>` : x.served ? `<span class="muted small">due ${esc(nzDate(D.sched))}</span>` : ''}</td><td>${x.paidOn ? `${x.paid !== '' && x.paid != null ? money(x.paid) : ''}<br><span class="muted small">${esc(nzDate(x.paidOn))}</span>` : x.served ? `<span class="muted small">due ${esc(nzDate(D.payDue))}</span>` : ''}</td>
        <td>${x.status === 'Withdrawn' ? st('Withdrawn', 'grey') : x.settled && !x.schedOn && !x.paidOn ? st('Settled', 'grey') + ' <span class="small muted">amounts not recorded</span>' : bad ? st(bad.k === 'pay' ? 'Payment late' : bad.k === 'sched' ? 'Schedule late' : 'Check', 'bad') : k ? st(k.left < 0 ? 'Late' : k.left === 0 ? 'Today' : W(k.left), k.cls) + ` <span class="small">${esc(k.k === 'sched' ? 'schedule' : k.k === 'pay' ? 'payment' : k.k === 'prov' ? 'provisional' : 'deductions')}</span>` : st(payStatus(x), 'ok')}</td></tr>`; }).join('')}</table>`
    : `<div class="empty2">${A.length ? 'No claims are live. Choose "All" to see the paid ones.' : 'No payment claims yet. Add each claim the day it is served, or bring the list in from a Procore pull file, then add the amounts from each payment schedule.'}</div>`}`);
  $('cShow').onchange = e => { F.show = e.target.value; view(); }; $('cNew').onclick = () => editPay(null); rowClick('#cBody tr[data-id]', editPay);
  $('cImp').onclick = () => $('cFile').click(); $('cFile').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) importClaims(f); };
}
const kpi = (b, s) => `<div class="kpi"><span>${esc(s)}</span><b>${esc(String(b))}</b></div>`;
export function editPay(x) {
  const isNew = !x, c = cfg(); x = x ? { ...x } : { id: uid(), kind: 'pay', served: today(), s20: 'Not checked' };
  const spec = [{ k: 'ref', l: 'Claim number', ph: 'e.g. PC-11' }, { k: 'period', l: 'Period claimed', ph: 'e.g. November 2026' }, { k: 'served', l: 'Served on (the day it reached the payer)', t: 'date' }, { k: 'claimed', l: 'Amount claimed this claim ($)', t: 'num' },
    { k: 'dueStated', l: 'Due date stated in the claim', t: 'date' }, { k: 's20', l: 'Meets s 20 (written, contract and period, amount, due date, calculation, made under the Act, Form 1)', t: 'sel', L: ['Not checked', 'Yes', 'No'] },
    { h: 'Payment schedule' }, { k: 'provOn', l: 'Provisional schedule issued', t: 'date' }, { k: 'schedOn', l: 'Payment schedule issued', t: 'date' }, { k: 'scheduled', l: 'Scheduled amount ($)', t: 'num' }, { k: 'schedBy', l: 'Issued by', ph: c.ic || 'Independent Certifier' },
    { k: 'reasons', l: 'How it was calculated and why it differs from the claim (s 21(3))', t: 'ta', rows: 3 },
    { h: 'Payment' }, { k: 'paidOn', l: 'Paid on', t: 'date' }, { k: 'paid', l: 'Amount paid ($)', t: 'num' }, { k: 'retention', l: 'Retention held this claim ($)', t: 'num' },
    { h: 'Records' }, { k: 'qsRef', l: 'QS reference', ph: 'e.g. Cuesko Payment Schedule No. 10' }, { k: 'link', l: 'Link to the claim or schedule', t: 'url' }, { k: 'settled', l: 'Settled before it was recorded here (no deadlines are run for it)', t: 'chk' }, { k: 'withdrawn', l: 'Withdrawn or replaced by a later claim', t: 'chk' }, { k: 'notes', l: 'Notes', t: 'ta', rows: 2 }];
  x.withdrawn = x.status === 'Withdrawn';
  const top = () => { if (isNew && !x.served) return ''; const D = payDates(x, c, payCal()), C = clocksOf(x), due = amountDue(x, c, payCal());
    return `<div class="cbox"><div class="cclk">${st('Dates', 'grey')} ${D.prov ? `Provisional schedule by ${esc(nzDate(D.prov))}, deductions by ${esc(nzDate(D.ded))}, ` : ''}payment schedule by <b>${esc(nzDate(D.sched))}</b>, payment due <b>${esc(nzDate(D.payDue))}</b>${x.dueStated && x.dueStated !== D.payDue ? `. The claim states ${esc(nzDate(x.dueStated))}: check which the contract supports` : ''}. Amount falling due: ${money(due.amount)}${x.schedOn && !due.inTime ? ' (the schedule was late, so the claimed amount)' : ''}.</div>${C.map(k => `<div class="cclk">${st(k.who, k.cls)} ${esc(k.txt)}</div>`).join('')}</div>`; };
  editor(isNew ? 'New payment claim' : `Payment claim ${x.ref}`, spec, x, isNew, top(), n => { if (!n.ref) n.ref = nextRef('pay', 'PC'); n.status = n.withdrawn ? 'Withdrawn' : payStatus(n); delete n.withdrawn;
    if (n.paidOn && (n.paid === '' || n.paid == null)) n.paid = amountDue(n, c, payCal()).amount; return n; }, 'claim');
}
// Procore keeps each payment claim as correspondence: bring in the list (numbers and dates). Amounts come from the schedules.
async function importClaims(file) {
  let j; try { j = JSON.parse(await file.text()); } catch (e) { j = null; }
  if (!isMirror(j)) return toast(`${file.name}: not a Procore pull file`, 7000);
  const host = j.host || 'https://us02.procore.com', L = j.items.filter(x => /payment claim/i.test(x.kind || '')), have = new Set(of('pay').map(x => x.id)), refs = new Set(of('pay').map(x => String(x.ref || '').replace(/\s+/g, '').toLowerCase()));
  const nu = L.map(x => { const no = String(x.no || '').trim(), shut = /closed/i.test(x.status || ''); return { id: 'pay-' + no.toLowerCase().replace(/[^a-z0-9]+/g, '-'), kind: 'pay', ref: no, title: x.title || '', served: x.issued || x.created || '', status: shut ? 'Settled' : 'Claim served', settled: shut, s20: 'Not checked', link: `${host}/${j.project}/project/generic_tools/show/${x.id}?tool_id=${x.tool}`, src: 'Procore', notes: (x.files || []).length ? 'Files in Procore: ' + x.files.slice(0, 4).join('; ') : '' }; })
    .filter(x => x.ref && !have.has(x.id) && !refs.has(x.ref.replace(/\s+/g, '').toLowerCase()));
  if (!L.length) return toast('No payment claims in that pull file', 6000);
  if (!nu.length) return toast(`All ${L.length} payment claims in that file are already here`, 6000);
  if (!(await confirmBox(`${file.name} holds ${L.length} payment claims; ${nu.length} are not here yet (${nu.slice(0, 6).map(x => x.ref).join(', ')}${nu.length > 6 ? '…' : ''}). They come in with the date each was sent in Procore as the served date, and no amounts: add the claimed, scheduled and paid amounts from each payment schedule.${nu.some(x => x.settled) ? ` ${nu.filter(x => x.settled).length} are closed in Procore: they come in as settled, with no deadlines run, until you add their dates.` : ''} Claims already here are left as they are.`, 'Add ' + nu.length))) return;
  const b = busy('Adding…'), stamp = new Date().toISOString(); try { await S.store.bulkSave(S.project.id, COLL, nu.map(x => ({ ...x, updated: stamp, updatedBy: S.user.email }))); toast(nu.length + ' claims added'); } catch (e) { toast('Could not add them: ' + e.message, 7000); } b.done();
}
export function payText(today0 = today()) {
  const c = cfg(), A = of('pay').filter(x => x.status !== 'Withdrawn').sort(payOrder), CS = costSummary(c, of('vpr'), of('costline'), A), live = A.filter(payLive);
  const lines = live.map(x => { const D = payDates(x, c, payCal()), due = amountDue(x, c, payCal()); return `${x.ref}${x.period ? ' (' + x.period + ')' : ''}: claimed ${money(x.claimed)}, served ${nzDate(x.served)}. ${x.schedOn ? `Scheduled ${money(x.scheduled)} on ${nzDate(x.schedOn)}.` : `Payment schedule due ${nzDate(D.sched)}.`} ${money(due.amount)} due for payment ${nzDate(D.payDue)}.`; });
  return `PAYMENT CLAIMS\nCertified to date ${money(CS.certified)}; paid to date ${money(CS.paid)}.\n${num(lines, x => x) === 'None.' ? 'No claims are waiting for a schedule or payment.' : num(lines, x => x)}`;
}

/* ---------------------------------------------------------------- cost */
const lineOrder = (a, b) => LINE_TYPES.indexOf(a.type) - LINE_TYPES.indexOf(b.type) || natural(a.ref || '', b.ref || '');
export const cost = () => costSummary(cfg(), of('vpr'), of('costline'), of('pay'));
const snaps = () => of('costsnap').sort((a, b) => String(b.date).localeCompare(String(a.date)));
export function costView() {
  const c = cfg(), CS = cost(), L = of('costline').sort(lineOrder), SN = snaps(), last = SN[0], V = of('vpr'), mv = last ? CS.forecast - (+last.forecast || 0) : null;
  const sign = v => v === 0 ? 'No change' : (v > 0 ? '+' : '−') + money(Math.abs(v)), row = (l, v, note, b) => `<tr${b ? ' class="ctot"' : ''}><td>${b ? '<b>' + esc(l) + '</b>' : esc(l)}</td><td class="num">${b ? '<b>' + money(v) + '</b>' : money(v)}</td><td class="muted small">${note || ''}</td></tr>`;
  const nI = V.filter(v => v.status === 'Instructed as a Variation').length, nP = V.filter(v => ['Issued', 'Response received', 'Accepted'].includes(v.status)).length, nl = t => L.filter(l => l.type === t).length;
  body(`<div class="fbar"><span style="flex:1"></span><button class="btn2 go" id="cNew">+ Cost line</button><button class="btn2" id="cSnap">Record this month's position</button><button class="btn2" id="cTxt">Cost report (text)</button></div>
    ${!(+c.contractSum) ? '<div class="empty2" style="margin-bottom:10px"><b>Enter the contract sum and contingency in Set-up first.</b> Approved and pending variations come from the Variations register and the cost lines below.</div>' : ''}
    <table class="ftable ccost">${row('Contract sum', CS.contract, nl('Contract sum adjustment') ? `including ${nl('Contract sum adjustment')} adjustment line${nl('Contract sum adjustment') === 1 ? '' : 's'}` : '')}${row('Approved variations', CS.approved, `${nI} instructed variation request${nI === 1 ? '' : 's'}${nl('Approved variation') ? `, ${nl('Approved variation')} cost line${nl('Approved variation') === 1 ? '' : 's'}` : ''}`)}${row('Adjusted contract sum', CS.adjusted, '', true)}
      ${row('Pending variations', CS.pending, `${nP} priced or being priced${nl('Pending variation') ? `, ${nl('Pending variation')} cost line${nl('Pending variation') === 1 ? '' : 's'}` : ''}`)}${row('Anticipated', CS.anticipated, nl('Anticipated') ? `${nl('Anticipated')} line${nl('Anticipated') === 1 ? '' : 's'}` : 'risk items not yet priced')}
      ${row('Forecast final cost', CS.forecast, mv != null ? `${sign(mv)} since ${esc(nzDate(last.date))}${last.source ? ' (' + esc(last.source) + ')' : ''}` : '', true)}${row('Budget (contract sum and contingency, unless set)', CS.budget, CS.overBudget ? st(money(CS.forecast - CS.budget) + ' over', 'bad') : st(money(CS.budget - CS.forecast) + ' within', 'ok'))}
      ${row('Contingency', CS.contingency, '')}${row('Contingency remaining (forecast)', CS.remaining, CS.contingency ? `${CS.remainingPct}% of the contingency${CS.remaining < 0 ? ' ' + st('Overspent', 'bad') : ''}` : '', true)}
      ${row('Certified to date', CS.certified, CS.pctComplete != null && CS.adjusted ? `${CS.pctComplete}% of the adjusted contract sum` : '')}${row('Paid to date', CS.paid, '')}</table>
    <h3 class="sec">Cost lines (${L.length})</h3><p class="muted small">Figures not held in the Variations register: the QS's agreed and pending totals, anticipated items, and adjustments to the contract sum. Quote the source of each.</p>
    ${L.length ? `<table class="ftable"><tr><th>Ref</th><th>Item</th><th>Type</th><th class="num">Amount</th><th class="hm">Source</th></tr>${L.map(l => `<tr class="click" data-id="${esc(l.id)}"><td><b>${esc(l.ref || '')}</b></td><td>${esc(l.text || '')}</td><td>${esc(l.type || '')}</td><td class="num">${money(l.amount)}</td><td class="hm small">${esc(l.source || '')}</td></tr>`).join('')}</table>` : '<p class="muted small">None.</p>'}
    <h3 class="sec">Month by month (${SN.length})</h3>${SN.length ? `<table class="ftable"><tr><th>Date</th><th>Source</th><th class="num">Forecast final cost</th><th class="num">Movement</th><th class="num">Contingency remaining</th><th class="num hm">Certified</th></tr>${SN.map((s, i) => { const prev = SN[i + 1], m = prev ? (+s.forecast || 0) - (+prev.forecast || 0) : null;
      return `<tr class="click" data-id="${esc(s.id)}"><td><b>${esc(nzDate(s.date))}</b></td><td>${esc(s.source || '')}</td><td class="num">${money(s.forecast)}</td><td class="num">${m == null ? '' : sign(m)}</td><td class="num">${money(s.remaining)}</td><td class="num hm">${money(s.certified)}</td></tr>`; }).join('')}</table>` : '<p class="muted small">No positions recorded yet. Record the position each month when the QS report arrives, so the movement can be reported.</p>'}`);
  $('cNew').onclick = () => editLine(null); $('cSnap').onclick = () => snapDialog(); $('cTxt').onclick = () => outBox('Cost report', costText(), 'For the cost section of the PCG report and the MD briefing. Check each figure against the QS report before it goes out.');
  document.querySelectorAll('#cBody tr[data-id]').forEach(r => r.onclick = () => { const x = all().find(y => y.id === r.dataset.id); if (!x) return; x.kind === 'costsnap' ? snapDialog(x) : editLine(x); });
}
export function editLine(l) {
  const isNew = !l; l = l ? { ...l } : { id: uid(), kind: 'costline', type: 'Pending variation', date: today() };
  const spec = [{ k: 'ref', l: 'Ref' }, { k: 'type', l: 'Type', t: 'sel', L: LINE_TYPES }, { k: 'text', l: 'Item', full: true }, { k: 'amount', l: 'Amount ($, a saving is negative)', t: 'num' }, { k: 'source', l: 'Source', ph: 'e.g. Cuesko Financial Report No. 9' }, { k: 'vprRef', l: 'Variation or CI reference' }, { k: 'date', l: 'As at', t: 'date' }, { k: 'notes', l: 'Notes', t: 'ta', rows: 2 }];
  editor(isNew ? 'New cost line' : `${l.ref} cost line`, spec, l, isNew, '', n => { if (!n.text) { toast('Say what the line is'); return null; } if (n.amount === '' || isNaN(+n.amount)) { toast('Enter the amount'); return null; } if (!n.ref) n.ref = nextRef('costline', 'C'); return n; }, 'cost line');
}
function snapDialog(s0) {
  const CS = s0 ? s0 : cost(), isNew = !s0, F2 = ['contract', 'approved', 'adjusted', 'pending', 'anticipated', 'forecast', 'contingency', 'remaining', 'certified', 'paid'], lab = { contract: 'Contract sum', approved: 'Approved variations', adjusted: 'Adjusted contract sum', pending: 'Pending variations', anticipated: 'Anticipated', forecast: 'Forecast final cost', contingency: 'Contingency', remaining: 'Contingency remaining', certified: 'Certified to date', paid: 'Paid to date' };
  modal(`<h2>${isNew ? 'Record this month\'s cost position' : 'Cost position ' + esc(nzDate(s0.date))}</h2><p class="muted small">${isNew ? 'The figures as they stand now. Record the position once the month\'s QS report is in, so next month\'s movement is measured from it.' : 'A recorded position. Delete it if it was recorded in error.'}</p>
    <div class="grid"><label class="f">As at<input type="date" id="snD" value="${esc((s0 && s0.date) || today())}"></label><label class="f">Source<input id="snS" value="${esc((s0 && s0.source) || '')}" placeholder="e.g. Cuesko Financial Report No. 9"></label></div>
    <table class="ftable ccost">${F2.map(k => `<tr><td>${esc(lab[k])}</td><td class="num">${money(CS[k])}</td></tr>`).join('')}</table><label class="f full">Notes<textarea id="snN" rows="2">${esc((s0 && s0.notes) || '')}</textarea></label>
    <div class="act">${isNew ? '' : '<button id="snDel" class="warn">Delete</button>'}<button id="snX">Cancel</button><button class="go" id="snOk">${isNew ? 'Record' : 'Save'}</button></div>`, true);
  $('snX').onclick = closeModal;
  $('snOk').onclick = async () => { const o = { ...(s0 || { id: uid(), kind: 'costsnap', ...Object.fromEntries(F2.map(k => [k, CS[k]])) }), date: $('snD').value || today(), source: $('snS').value.trim(), notes: $('snN').value.trim() };
    try { await save(o); closeModal(); toast('Cost position recorded'); } catch (e) { toast('Could not save: ' + e.message, 6000); } };
  if ($('snDel')) $('snDel').onclick = async () => { if (!(await confirmBox('Delete this recorded position? This cannot be undone.', 'Delete'))) return; await S.store.deleteItem(S.project.id, COLL, s0.id); closeModal(); };
}
export function costText() {
  const c = cfg(), CS = cost(), last = snaps()[0], mv = last ? CS.forecast - (+last.forecast || 0) : null, sign = v => v === 0 ? 'no change' : (v > 0 ? 'an increase of ' : 'a decrease of ') + money(Math.abs(v));
  if (!(+c.contractSum)) return 'COST\nThe contract sum is not set up in the Contract section yet.';
  return `COST
Forecast final cost ${money(CS.forecast)}${mv != null ? `, ${sign(mv)} since ${nzDate(last.date)}${last.source ? ' (' + last.source + ')' : ''}` : ''}. Budget ${money(CS.budget)}: ${CS.overBudget ? money(CS.forecast - CS.budget) + ' over' : money(CS.budget - CS.forecast) + ' within'}.
Contract sum ${money(CS.contract)}; approved variations ${money(CS.approved)}, adjusted contract sum ${money(CS.adjusted)}. Pending variations ${money(CS.pending)}; anticipated ${money(CS.anticipated)}.
Contingency ${money(CS.contingency)}: ${money(CS.remaining)} remaining on the forecast${CS.contingency ? ` (${CS.remainingPct}%)` : ''}.
Certified to date ${money(CS.certified)}${CS.pctComplete != null && CS.adjusted ? ` (${CS.pctComplete}% of the adjusted contract sum)` : ''}; paid to date ${money(CS.paid)}.`;
}

/* ---------------------------------------------------------------- for This week and the MD briefing */
export function extraRunning(R) {
  of('pay').forEach(x => clocksOf(x).filter(k => k.cls === 'bad' || k.cls === 'warn' || (k.due && k.left != null && k.left <= 5)).forEach(k => R.push({ id: x.id, what: `${x.ref} payment claim${x.claimed ? ' ' + money(x.claimed) : ''}`, txt: k.txt, due: k.due || '', cls: k.cls === 'info' ? 'warn' : k.cls, who: k.who, tab: 'pay' })));
  of('risk').filter(r => riskLive(r) && r.review && gap(today(), r.review) <= 3).forEach(r => R.push({ id: r.id, what: `${r.ref} ${one(r.text)}`, txt: r.review < today() ? `Review was due ${nzDate(r.review)}. ${riskLabel(r)}.` : `Review due ${nzDate(r.review)}. ${riskLabel(r)}.`, due: r.review, cls: r.review < today() ? 'bad' : 'warn', who: r.owner || '', tab: 'risk' }));
}
