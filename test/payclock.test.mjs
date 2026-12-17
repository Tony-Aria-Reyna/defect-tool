// Payment claim clocks and the cost position (js/payclock.js).
import * as P from '../js/payclock.js';
let pass = 0, fail = 0; const t = (name, fn) => { try { fn(); pass++; } catch (e) { fail++; console.log('FAIL', name, '\n ', e.message); } };
const eq = (a, b, m) => { const x = JSON.stringify(a), y = JSON.stringify(b); if (x !== y) throw new Error((m || '') + ' expected ' + y + ' got ' + x); };
const ok = (v, m) => { if (!v) throw new Error(m || 'not true'); };
const cal = { region: 'Auckland / Northland', extra: [] }, nzs = { form: 'NZS 3910:2023' }, cca = { payCca: true };

t('NZS 3910 dates step over Christmas (24 Dec to 5 Jan)', () => {
  const D = P.payDates({ served: '2026-12-18' }, nzs, cal);
  eq([D.prov, D.ded, D.sched, D.payDue], ['2027-01-11', '2027-01-14', '2027-01-18', '2027-01-25']);
});
t('Construction Contracts Act defaults: 20 working days, Christmas excluded (s 5 para (c))', () => {
  const D = P.payDates({ served: '2026-12-18' }, cca, cal); eq([D.prov, D.ded, D.sched, D.payDue], ['', '', '2027-01-28', '2027-01-28']);
  eq(P.payDates({ served: '2027-03-01' }, cca, cal).sched, '2027-03-31', 'March: Good Friday and Easter Monday step it on two days');
  eq(P.payDates({ served: '2027-05-03' }, cca, cal).sched, '2027-05-31', 'May: no holidays');
});
t('Act defaults ignore the contract\'s own extra non-working days', () => {
  eq(P.payDates({ served: '2027-05-03' }, cca, { ...cal, extra: ['2027-05-12'] }).sched, '2027-05-31');
  eq(P.payDates({ served: '2027-05-03' }, nzs, { ...cal, extra: ['2027-05-12'] }).sched, '2027-05-20');
});
t('periods can be set per contract', () => { eq(P.payDates({ served: '2027-05-03' }, { schedWD: 10, payWD: 15 }, cal).payDue, '2027-05-24'); });
t('no schedule yet: the deadline runs, with the s 22 warning', () => {
  const C = P.payClocks({ served: '2026-12-18', claimed: 412000 }, nzs, cal, '2027-01-13'), s = C.find(x => x.k === 'sched');
  eq([s.due, s.left, s.cls], ['2027-01-18', 3, 'warn']); ok(/\$412,000/.test(s.txt) && /s 22/.test(s.txt));
  ok(C.some(x => x.k === 'ded' && x.left === 1), 'deductions window still open');
});
t('schedule missed: bad, and the claimed amount is what falls due', () => {
  const x = { served: '2026-12-18', claimed: 412000 }, C = P.payClocks(x, nzs, cal, '2027-01-19');
  eq(C.find(c => c.k === 'sched').cls, 'bad'); eq(P.amountDue(x, nzs, cal).amount, 412000);
});
t('schedule in time for less, with no reasons: warned; the scheduled amount falls due', () => {
  const x = { served: '2026-12-18', claimed: 412000, schedOn: '2027-01-15', scheduled: 380000 }, C = P.payClocks(x, nzs, cal, '2027-01-19');
  ok(C.some(c => c.k === 'reasons')); eq(P.amountDue(x, nzs, cal).amount, 380000); ok(!C.some(c => c.k === 'sched'));
  ok(!P.payClocks({ ...x, reasons: 'Defective cladding' }, nzs, cal, '2027-01-19').some(c => c.k === 'reasons'));
});
t('schedule given late: flagged, and the claimed amount falls due', () => {
  const x = { served: '2026-12-18', claimed: 412000, schedOn: '2027-01-20', scheduled: 380000 };
  eq(P.payClocks(x, nzs, cal, '2027-01-21').find(c => c.k === 'sched').cls, 'bad'); eq(P.amountDue(x, nzs, cal).amount, 412000);
});
t('payment: due, late and part paid', () => {
  const x = { served: '2026-12-18', claimed: 412000, schedOn: '2027-01-15', scheduled: 380000, reasons: 'x' };
  eq(P.payClocks(x, nzs, cal, '2027-01-26').find(c => c.k === 'pay').cls, 'bad');
  const paid = P.payClocks({ ...x, paidOn: '2027-01-27', paid: 300000 }, nzs, cal, '2027-02-01');
  ok(paid.some(c => c.k === 'pay' && /2 working days after/.test(c.txt))); ok(paid.some(c => c.k === 'part'));
  eq(P.payClocks({ ...x, paidOn: '2027-01-22', paid: 380000 }, nzs, cal, '2027-02-01').length, 0, 'paid in full and on time: nothing to show');
});
t('no served date: asks for it', () => { eq(P.payClocks({ claimed: 5 }, nzs, cal, '2027-01-01').map(c => c.k), ['served']); });
t('settled before it was recorded: nothing runs until dates are added', () => {
  eq(P.payClocks({ served: '2026-10-12', settled: true }, nzs, cal, '2026-12-18').length, 0); eq(P.payLive({ settled: true }), false);
  ok(P.payClocks({ served: '2026-10-12', settled: true, schedOn: '2026-10-30', scheduled: 5, claimed: 9 }, nzs, cal, '2026-12-18').length > 0, 'once a date is added the record is tested');
});
t('withdrawn: nothing runs', () => { eq(P.payClocks({ served: '2026-12-18', status: 'Withdrawn' }, nzs, cal, '2027-02-01').length, 0); });
t('cost position', () => {
  const vprs = [{ status: 'Instructed as a Variation', price: 50000, agreed: 45000 }, { status: 'Response received', price: 20000 }, { status: 'Declined', price: 99999 }, { status: 'Issued', estimate: 10000 }];
  const lines = [{ type: 'Approved variation', amount: 5000 }, { type: 'Anticipated', amount: 30000 }, { type: 'Contract sum adjustment', amount: -1000 }];
  const pays = [{ schedOn: '2027-01-15', scheduled: 380000, claimed: 412000, paidOn: '2027-01-22', paid: 380000 }, { claimed: 10, status: 'Withdrawn', schedOn: '2027-01-01', scheduled: 10 }];
  const S = P.costSummary({ contractSum: 1000000, contingency: 100000 }, vprs, lines, pays);
  eq([S.contract, S.approved, S.adjusted, S.pending, S.anticipated, S.forecast], [999000, 50000, 1049000, 30000, 30000, 1109000]);
  eq([S.used, S.remaining, S.remainingPct, S.certified, S.paid, S.budget, S.overBudget], [110000, -10000, -10, 380000, 380000, 1099000, true]);
});
console.log(`payclock: ${pass} passed, ${fail} failed`); if (fail) process.exit(1);
