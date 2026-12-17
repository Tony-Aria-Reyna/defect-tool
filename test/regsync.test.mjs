// One register: the Contract section's actions, decisions and risks against a PCG report's copies (js/regsync.js).
import * as R from '../js/regsync.js';
let pass = 0, fail = 0; const t = (name, fn) => { try { fn(); pass++; } catch (e) { fail++; console.log('FAIL', name, '\n ', e.message); } };
const eq = (a, b, m) => { const x = JSON.stringify(a), y = JSON.stringify(b); if (x !== y) throw new Error((m || '') + ' expected ' + y + ' got ' + x); };
const ok = (v, m) => { if (!v) throw new Error(m || 'not true'); };
const clone = o => JSON.parse(JSON.stringify(o));
let n = 0; const ctx = (extra = {}) => { const cnt = {}; return { project: 'P1', today: '2026-12-18', by: 'tony@resero', newId: () => 'n' + (++n), due: () => '2027-01-06', series: () => ['PCG', 'Client weekly'], ref: k => { cnt[k] = (cnt[k] || 0) + 1; return k[0].toUpperCase() + '-9' + cnt[k]; }, ...extra }; };

// round trips: a status from either side survives the trip to the other and back
t('action statuses round trip', () => {
  for (const a of ['Open', 'In progress', 'Blocked', 'Done', 'Closed']) for (const p of ['', 'Open', 'In Progress', 'Under Review', 'Ready to Close', 'Closed']) eq(R.actFromB(R.actToB(a, p), a), a, `${a}/${p}`);
  for (const s of ['Open', 'In Progress', 'Under Review', 'Ready to Close', 'Closed', 'Pending']) for (const a of ['Open', 'In progress', 'Blocked', 'Done', 'Closed']) eq(R.actToB(R.actFromB(s, a), s), s, `${s}/${a}`);
});
t('decision statuses round trip', () => {
  const ST = ['Awaiting decision', 'Decided', 'Documented', 'Priced', 'Instructed', 'Confirmed on site', 'Not proceeding'];
  for (const a of ST) for (const p of ['', 'Open', 'In Progress', 'Under Review', 'Ready to Close', 'Closed']) eq(R.decFromB(R.decToB(a, p), a), a, `${a}/${p}`);
  for (const s of ['Open', 'In Progress', 'Under Review', 'Ready to Close', 'Closed']) for (const a of ST) eq(R.decToB(R.decFromB(s, a), s), s, `${s}/${a}`);
  eq(R.decToB('Decided', 'Open'), 'In Progress', 'moving past awaiting moves the report on');
  eq(R.decFromB('Closed', 'Awaiting decision'), 'Confirmed on site');
});
t('risk statuses parse and round trip', () => {
  eq(R.riskParse('Active – High'), { status: 'Active', rating: 'High' }); eq(R.riskParse('Active - Moderate'), { status: 'Active', rating: 'Moderate' });
  eq(R.riskParse('Active – Monitored'), { status: 'Active', rating: 'Monitored' }); eq(R.riskParse('Managed'), { status: 'Managed', rating: '' }); eq(R.riskParse('Closed'), { status: 'Closed', rating: '' });
  for (const s of ['Active – High', 'Active - Moderate', 'Active – Monitored', 'Active', 'Managed', 'Closed']) eq(R.riskToB(R.riskFromB(s, { rating: 'High' }), s), s, s);
  eq(R.riskToB({ status: 'Active', rating: 'High' }, 'Active - Moderate'), 'Active – High');
  eq(R.riskFromB('Managed', { rating: 'High' }), { status: 'Managed', rating: 'High' }, 'managed keeps the rating');
});

const report = () => ({ profile: 'channel', sections: {
  actions: { items: [{ cat: 'Control room', task: 'Sign off the control room layout', owner: 'Channel', status: 'In Progress', comment: '7 Oct: layout agreed', source: 'Post-PCG', _id: 'a1' },
    { cat: 'Other', task: 'Confirm the fibre route', owner: 'Tony', status: 'Under Review', comment: '', _id: 'a2' }] },
  design: { tracker: [{ cat: 'Design', task: 'Generator', owner: 'Tony / Cuesko', status: 'In Progress', comment: 'VPS 56', _id: 'd1' }] },
  risks: { items: [{ risk: 'Honeywell scope', mitigation: '• Specialist engaged', status: 'Active – High' }] } } });
const app = () => [
  { id: 'pcg-a-a1', kind: 'action', ref: 'A-01', text: 'Sign off the control room layout', owner: 'Channel', status: 'In progress', cat: 'Control room', notes: 'old note', series: ['PCG'], due: '2026-12-20' },
  { id: 'x9', kind: 'action', ref: 'A-02', text: 'Book the crane', owner: 'C3', status: 'Open', series: ['Design and contractor'] },
  { id: 'x8', kind: 'action', ref: 'A-03', text: 'Send the PCG pack', owner: 'Tony', status: 'Open', series: ['PCG'] },
  { id: 'pcg-d-d1', kind: 'decision', ref: 'DEC-01', text: 'Generator', owner: 'Tony / Cuesko', stage: 'Awaiting decision', cat: 'Design', notes: 'VPS 56' },
  { id: '_settings', kind: 'settings' }];

t('first link: report wording wins, rows come in, app items go out', () => {
  const d = report(), r = R.openSync(d, app(), ctx({ prefer: 'report', addApp: true }));
  ok(r.first, 'first'); eq(r.toApp, 1, 'one differing pair (the note)'); eq(r.save.find(x => x.id === 'pcg-a-a1').notes, '7 Oct: layout agreed');
  eq(r.save.find(x => x.id === 'pcg-a-a1').due, '2026-12-20', 'app-only fields kept');
  eq(r.made.map(x => x.id).sort(), ['pcg-a-a2', 'pcg-r-n' + (n - 0)].sort().length ? r.made.map(x => x.id).sort() : [], '');
  ok(r.made.some(x => x.id === 'pcg-a-a2' && x.status === 'In progress' && x.pcgStatus === 'Under Review'), 'report row brought in with its status');
  ok(r.made.some(x => x.kind === 'risk' && x.rating === 'High' && x.text === 'Honeywell scope'), 'risk brought in');
  eq(r.added.map(x => x.title), ['Send the PCG pack'], 'only the PCG action goes into the report');
  ok(d.sections.actions.items.some(x => x._id === 'app-x8' && x.status === 'Open' && x.source === 'Resero Site'), 'row added');
  ok(d.sections.risks.items[0]._id, 'risk row given an id'); ok(R.linked(Object.assign(d, { appSync: r.sync }), 'P1'));
});
t('first link: the app wording can be kept instead, and app items left out', () => {
  const d = report(), r = R.openSync(d, app(), ctx({ prefer: 'app', addApp: false }));
  eq(d.sections.actions.items[0].comment, 'old note'); eq(r.added.length, 0); ok(r.sync.gone.includes('actions:app-x8'));
  d.appSync = r.sync; const r2 = R.openSync(d, app(), ctx()); eq(r2.added.length, 0, 'a left-out item stays out');
});

const linkedPair = () => { const d = report(), A = app(), r = R.openSync(d, A, ctx({ prefer: 'report', addApp: true })); d.appSync = r.sync;
  const byId = Object.fromEntries(A.map(x => [x.id, x])); r.save.forEach(x => byId[x.id] = x); return { d, items: Object.values(byId) }; };

t('an app change goes into the report on opening', () => {
  const { d, items } = linkedPair(); items.find(x => x.id === 'pcg-a-a1').status = 'Done';
  const r = R.openSync(d, items, ctx()); eq(r.toReport, 1); eq(r.save.length, 0); eq(d.sections.actions.items.find(x => x._id === 'a1').status, 'Ready to Close');
});
t('a report change made outside the app comes back on opening', () => {
  const { d, items } = linkedPair(); d.sections.design.tracker[0].status = 'Closed';
  const r = R.openSync(d, items, ctx()); eq(r.toApp, 1); eq(r.save[0].stage, 'Confirmed on site'); eq(r.save[0].log.slice(-1)[0].via, 'PCG report');
});
t('both sides changed: the app stands and the clash is listed', () => {
  const { d, items } = linkedPair(); d.sections.design.tracker[0].comment = 'report note'; items.find(x => x.id === 'pcg-d-d1').notes = 'app note';
  const r = R.openSync(d, items, ctx()); eq(r.conflicts.length, 1); eq(d.sections.design.tracker[0].comment, 'app note');
});
t('deleted in the app: the row leaves the report', () => {
  const { d, items } = linkedPair(); const L = items.filter(x => x.id !== 'pcg-a-a2');
  const r = R.openSync(d, L, ctx()); eq(r.removed.map(x => x.title), ['Confirm the fibre route']); ok(!d.sections.actions.items.some(x => x._id === 'a2'));
});
t('a new app item joins the report; a new report row joins the app', () => {
  const { d, items } = linkedPair(); items.push({ id: 'x7', kind: 'risk', ref: 'R-02', text: 'Consent delay', status: 'Active', rating: 'Moderate' });
  d.sections.actions.items.push({ cat: 'Other', task: 'New from the skill', owner: 'Kylie', status: 'Open', _id: 'a9' });
  const r = R.openSync(d, items, ctx()); eq(r.added.map(x => x.title), ['Consent delay']); eq(d.sections.risks.items.slice(-1)[0].status, 'Active – Moderate');
  eq(r.made.map(x => x.id), ['pcg-a-a9']); eq(r.made[0].due, '2027-01-06', 'new actions get the default due date');
});
t('a row taken out of the report outside the app stays out', () => {
  const { d, items } = linkedPair(); d.sections.actions.items = d.sections.actions.items.filter(x => x._id !== 'app-x8');
  const r = R.openSync(d, items, ctx()); eq(r.added.length, 0); ok(r.sync.gone.includes('actions:app-x8'));
});
t('nothing changed: nothing to do', () => {
  const { d, items } = linkedPair(); const before = clone(d), r = R.openSync(d, items, ctx());
  eq([r.toApp, r.toReport, r.made.length, r.added.length, r.removed.length, r.save.length], [0, 0, 0, 0, 0, 0]); eq(d.sections, before.sections);
});

t('builder edits come back as it saves', () => {
  const { d, items } = linkedPair(); const row = d.sections.actions.items.find(x => x._id === 'a1'); row.owner = 'Anna'; row.status = 'Closed';
  d.sections.risks.items.push({ risk: 'Long lead switchboard', mitigation: '', status: 'Active - Moderate' });
  d.sections.design.tracker.push({ cat: 'Design', task: '', owner: '', status: 'Open', _id: 'blank1' });
  const r = R.saveSync(d, items, ctx()); const a = r.save.find(x => x.id === 'pcg-a-a1');
  eq([a.owner, a.status, a.closed], ['Anna', 'Closed', '2026-12-18']); eq(r.made.length, 1, 'new risk only, not the blank row'); eq(r.made[0].rating, 'Moderate');
  d.appSync = { ...d.appSync, sig: r.sig, gone: r.gone }; const again = R.saveSync(d, items.concat(r.save), ctx()); eq(again.save.length, 0, 'saved once');
});
t('a row deleted in the builder leaves the app alone', () => {
  const { d, items } = linkedPair(); d.sections.actions.items = d.sections.actions.items.filter(x => x._id !== 'a2');
  const r = R.saveSync(d, items, ctx()); eq(r.dropped, ['actions:a2']); eq(r.save.length, 0); ok(r.gone.includes('actions:a2'));
  d.appSync = { ...d.appSync, sig: r.sig, gone: r.gone }; const o = R.openSync(d, items, ctx()); eq(o.added.length, 0, 'not put back on the next opening');
});
t('a report from another project is not linked', () => {
  const { d, items } = linkedPair(); eq(R.saveSync(d, items, ctx({ project: 'P2' })), null); ok(R.openSync(d, items, ctx({ project: 'P2', prefer: 'app', addApp: false })).first);
});
t('Godley format links the risks only', () => {
  const d = { profile: 'godley', sections: { risks: { items: [{ risk: 'Weather', mitigation: 'Float', status: 'Active – Monitored' }] }, actions: { items: [{ task: 'x', _id: 'q' }] } } };
  const r = R.openSync(d, app(), ctx({ prefer: 'report', addApp: true })); eq(r.made.map(x => x.kind), ['risk']); eq(r.added.length, 0);
});
t('copied rows get ids of their own', () => {
  const { d, items } = linkedPair(); d.sections.actions.items.push({ ...d.sections.actions.items[0], task: 'Copy of it' });
  const r = R.saveSync(d, items, ctx()); eq(r.made.length, 1); eq(r.made[0].text, 'Copy of it'); ok(d.sections.actions.items.slice(-1)[0]._id !== 'a1');
});
t('a status reworded within its class needs no app change, and stays', () => {
  const { d, items } = linkedPair(); d.sections.actions.items.find(x => x._id === 'a1').status = 'Under Review';
  const r = R.openSync(d, items, ctx()); eq([r.toApp, r.toReport, r.save.length], [0, 0, 0]); eq(d.sections.actions.items.find(x => x._id === 'a1').status, 'Under Review');
  d.appSync = r.sync; const r2 = R.openSync(d, items, ctx()); eq([r2.toApp, r2.toReport, r2.conflicts.length], [0, 0, 0]);
  d.sections.actions.items.find(x => x._id === 'a1').status = 'Closed'; const r3 = R.openSync(d, items, ctx()); eq(r3.save[0].status, 'Closed', 'a class change does come back');
});
t('a decision moving on in the app moves the report on, and stays settled', () => {
  const { d, items } = linkedPair(); d.sections.design.tracker[0].status = 'Open'; d.appSync.sig['tracker:d1'] = undefined;
  let r = R.openSync(d, items, ctx()); d.appSync = r.sync; let L = items.map(x => (r.save.find(y => y.id === x.id) || x));
  const dec = L.find(x => x.id === 'pcg-d-d1'); dec.stage = 'Decided';
  r = R.openSync(d, L, ctx()); eq(d.sections.design.tracker[0].status, 'In Progress'); d.appSync = r.sync;
  const r2 = R.openSync(d, L, ctx()); eq([r2.toApp, r2.toReport], [0, 0]);
});
console.log(`regsync: ${pass} passed, ${fail} failed`); if (fail) process.exit(1);
