// Payment claims and cost: the dates that follow from serving a payment claim, and the cost position. No DOM, so it runs under
// plain node: test/payclock.test.mjs.
//
// Construction Contracts Act 2002: the payer must give a payment schedule within the time the contract sets, or within 20 working
// days after the claim is served if the contract sets none, or become liable for the claimed amount on the due date (s 22). A
// schedule for less than the claim must say how the amount was calculated and why it differs, with the reason for any amount
// withheld (s 21(3)). Payment is due when the contract says, or 20 working days after service (s 18).
// For those sections a working day is not a Saturday, a Sunday, a listed public holiday (Waitangi and Anzac Day moved to the
// Monday when they fall at a weekend), the provincial anniversary day, or a day from 24 December to 5 January (s 5, "working day",
// para (c), as replaced in 2015). That is the same calendar as NZS 3910's Working Days, so workdays.js serves both.
// NZS 3910 (2013 and 2023, 12.2): provisional payment schedule within 7 Working Days of service, the Principal's amendments or
// deductions by 10, the payment schedule by 12, and payment due 17 Working Days after service.
import { addWD, wdBetween } from './workdays.js';

export const PAY_DEF = { provWD: 7, dedWD: 10, schedWD: 12, payWD: 17, payCca: false };
export const PAY_ST = ['Claim served', 'Schedule issued', 'Paid', 'Withdrawn'];
const n = v => +v || 0, has = v => v !== '' && v != null && !isNaN(+v);
const nz = iso => { if (!iso) return ''; const d = new Date(iso + 'T00:00'); return isNaN(d) ? iso : d.toLocaleDateString('en-NZ', { day: 'numeric', month: 'short', year: 'numeric' }); };
const $ = v => '$' + Math.round(n(v)).toLocaleString('en-NZ');
const WD = k => `${k} working day${Math.abs(k) === 1 ? '' : 's'}`;

// the periods that apply: the contract's own, or the Act's defaults where the contract sets none
export function periods(c = {}) {
  if (c.payCca) return { prov: 0, ded: 0, sched: 20, pay: 20, basis: 'Construction Contracts Act 2002 defaults (ss 18 and 22): the contract sets no payment periods' };
  const p = k => has(c[k]) && +c[k] > 0 ? +c[k] : PAY_DEF[k];
  return { prov: p('provWD'), ded: p('dedWD'), sched: p('schedWD'), pay: p('payWD'), basis: `Clause 12.2 of ${c.form || 'NZS 3910'}, as set up for this contract` };
}
// cal: { region, extra }. The Act's own defaults run on its calendar alone, without the contract's extra non-working days.
export function payDates(x, c = {}, cal = {}) {
  const P = periods(c), k = c.payCca ? { region: cal.region } : cal, s = x.served;
  if (!s) return { ...P, prov: '', ded: '', sched: '', payDue: '' };
  return { ...P, prov: P.prov ? addWD(s, P.prov, k) : '', ded: P.ded ? addWD(s, P.ded, k) : '', sched: addWD(s, P.sched, k), payDue: addWD(s, P.pay, k) };
}
// The amount that falls due: the scheduled amount if a schedule was given in time, otherwise the claimed amount (s 22).
export function amountDue(x, c = {}, cal = {}) {
  const D = payDates(x, c, cal), inTime = !!(x.schedOn && D.sched && x.schedOn <= D.sched);
  return { amount: inTime && has(x.scheduled) ? n(x.scheduled) : n(x.claimed), inTime, D };
}

// Each clock on one claim: { k, txt, due, left, cls, who }. left = working days from today (negative = past).
export function payClocks(x, c = {}, cal = {}, today) {
  const out = []; if (x.status === 'Withdrawn' || (x.settled && !x.schedOn && !x.paidOn)) return out;   // settled before it was recorded here
  const { amount, inTime, D } = amountDue(x, c, cal), gap = (a, b) => wdBetween(a, b, c.payCca ? { region: cal.region } : cal);
  if (!x.served) { out.push({ k: 'served', txt: 'The date the claim was served is not recorded, so no deadline can be worked out. Record it from the email or Procore.', cls: 'warn', who: 'You' }); return out; }
  if (x.s20 === 'No') out.push({ k: 's20', txt: 'Recorded as not meeting s 20 (written, identifies the contract, period and work, states the amount and due date, shows the calculation, says it is made under the Act, with Form 1). Take advice before relying on that: the contract timetable below still applies.', cls: 'warn', who: 'You' });
  if (!x.schedOn) {
    if (D.prov && !x.provOn) { const left = gap(today, D.prov); out.push({ k: 'prov', txt: left >= 0 ? `Provisional payment schedule due by ${nz(D.prov)} (${WD(left)} left).` : `Provisional payment schedule was due ${nz(D.prov)}.`, due: D.prov, left, cls: left <= 2 ? 'warn' : 'info', who: c.ic || 'Independent Certifier' }); }
    if (D.ded) { const left = gap(today, D.ded); if (left >= 0) out.push({ k: 'ded', txt: `The Principal can notify amendments or deductions (for example liquidated damages) by ${nz(D.ded)} (${WD(left)} left).`, due: D.ded, left, cls: left <= 2 ? 'warn' : 'info', who: c.principal || 'Principal' }); }
    const left = gap(today, D.sched);
    out.push({ k: 'sched', txt: left >= 0 ? `Payment schedule due by ${nz(D.sched)} (${WD(left)} left). If none is given in time, the full claimed amount of ${$(x.claimed)} becomes payable on ${nz(D.payDue)} (s 22).` : `No payment schedule recorded by ${nz(D.sched)}. Unless one was given, the Principal is liable for the full claimed amount of ${$(x.claimed)}, due ${nz(D.payDue)} (s 22).`, due: D.sched, left, cls: left < 0 ? 'bad' : left <= 3 ? 'warn' : 'info', who: c.ic || 'Independent Certifier' });
  } else {
    const late = gap(D.sched, x.schedOn);
    if (late > 0) out.push({ k: 'sched', txt: `Payment schedule given ${nz(x.schedOn)}, ${WD(late)} after the deadline of ${nz(D.sched)}. The claimed amount of ${$(x.claimed)} became payable in full (s 22), unless the claim itself was not valid.`, cls: 'bad', who: c.ic || 'Independent Certifier' });
    if (has(x.scheduled) && n(x.scheduled) < n(x.claimed) && !String(x.reasons || '').trim()) out.push({ k: 'reasons', txt: `Scheduled ${$(x.scheduled)} against ${$(x.claimed)} claimed, with no reasons recorded. A schedule for less than the claim must show the calculation and the reasons for the difference (s 21(3)). Record them from the schedule.`, cls: 'warn', who: 'You' });
  }
  if (!x.paidOn) { const left = gap(today, D.payDue);
    out.push({ k: 'pay', txt: left >= 0 ? `Payment of ${$(amount)} due ${nz(D.payDue)} (${WD(left)} left).` : `Payment of ${$(amount)} was due ${nz(D.payDue)} and is not recorded as paid.`, due: D.payDue, left, cls: left < 0 ? 'bad' : left <= 3 ? 'warn' : 'info', who: c.principal || 'Principal' }); }
  else { const late = gap(D.payDue, x.paidOn);
    if (late > 0) out.push({ k: 'pay', txt: `Paid ${nz(x.paidOn)}, ${WD(late)} after the due date of ${nz(D.payDue)}.`, cls: 'warn', who: c.principal || 'Principal' });
    if (has(x.paid) && n(x.paid) < amount) out.push({ k: 'part', txt: `Paid ${$(x.paid)} of the ${$(amount)} due${inTime ? '' : ' (no schedule was given in time, so the claimed amount was due)'}.`, cls: 'warn', who: c.principal || 'Principal' }); }
  return out;
}
export const payStatus = x => x.status === 'Withdrawn' ? 'Withdrawn' : x.paidOn ? 'Paid' : x.schedOn ? 'Schedule issued' : x.settled ? 'Settled' : 'Claim served';
export const payLive = x => x.status !== 'Withdrawn' && !x.paidOn && !x.settled;

// The cost position. c: set-up (contractSum, contingency); vprs: variation price requests; lines: cost lines entered by hand;
// pays: payment claims. Approved variations are those instructed; pending ones are priced or being priced.
export const LINE_TYPES = ['Approved variation', 'Pending variation', 'Anticipated', 'Contract sum adjustment'];
export function costSummary(c = {}, vprs = [], lines = [], pays = []) {
  const live = v => ['Issued', 'Response received', 'Accepted'].includes(v.status), done = v => v.status === 'Instructed as a Variation';
  const val = v => has(v.agreed) ? n(v.agreed) : n(v.price), sum = (L, f) => L.reduce((s, x) => s + f(x), 0), byType = t => sum(lines.filter(l => l.type === t), l => n(l.amount));
  const adj = byType('Contract sum adjustment'), approved = sum(vprs.filter(done), val) + byType('Approved variation'), pending = sum(vprs.filter(live), v => n(v.price) || n(v.estimate)) + byType('Pending variation'), anticipated = byType('Anticipated');
  const contract = n(c.contractSum) + adj, adjusted = contract + approved, forecast = adjusted + pending + anticipated, cont = n(c.contingency);
  const P = pays.filter(x => x.status !== 'Withdrawn'), certified = sum(P.filter(x => x.schedOn), x => has(x.scheduled) ? n(x.scheduled) : n(x.claimed)), paid = sum(P.filter(x => x.paidOn), x => has(x.paid) ? n(x.paid) : 0);
  const used = forecast - contract, budget = n(c.budget) || contract + cont;
  return { contract, approved, adjusted, pending, anticipated, forecast, contingency: cont, used, remaining: cont - used, remainingPct: cont ? Math.round(1000 * (cont - used) / cont) / 10 : null,
    certified, paid, toComplete: Math.max(0, forecast - certified), pctComplete: adjusted ? Math.round(1000 * certified / adjusted) / 10 : null, budget, overBudget: !!budget && forecast > budget };
}
