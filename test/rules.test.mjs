// Security rules tests. Run on GitHub before every rules deploy (see .github/workflows/rules-test.yml):
//   firebase emulators:exec --only firestore,storage --project demo-resero "node test/rules.test.mjs"
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { readFileSync } from 'fs';
import { doc, getDoc, setDoc, updateDoc, deleteDoc, arrayUnion, serverTimestamp, collection, addDoc, getDocs, query, where } from 'firebase/firestore';
import { ref, getBytes, uploadBytes } from 'firebase/storage';

const env = await initializeTestEnvironment({ projectId: 'demo-resero', firestore: { rules: readFileSync('firestore.rules', 'utf8') }, storage: { rules: readFileSync('storage.rules', 'utf8') } });
const P = 'p1';
const seed = async () => env.withSecurityRulesDisabled(async ctx => {
  const db = ctx.firestore();
  await setDoc(doc(db, 'system/admins'), { uids: ['super'] });
  await setDoc(doc(db, 'projects', P), { name: 'T', memberUids: ['adm', 'ed', 'con', 'mm', 'cli', 'vm', 'lim', 'fm', 'ins', 'nvc'], members: { adm: 'admin', ed: 'editor', con: 'contractor', mm: 'editor', cli: 'viewer', vm: 'editor', lim: 'editor', fm: 'client', ins: 'inspector', nvc: 'client' },
    access: { orgs: { 'mm.co.nz': { sections: ['dash', 'defects'], sources: ['MM'] } }, people: { 'vm@client.co.nz': { sections: ['defects', 'guide'], sources: ['Residents'] }, 'lim@resero.co.nz': { sections: ['defects'] } } },
    restrictedTo: ['client.co.nz'], selfCloseSources: ['Miles list'], seq: 3 });
  await setDoc(doc(db, `projects/${P}/defects/D-1`), { source: 'PC', status: 'Open', history: [{ t: '1', who: 'a', txt: 'Raised' }], createdBy: 'adm@resero.co.nz', updatedBy: 'adm@resero.co.nz' });
  await setDoc(doc(db, `projects/${P}/defects/MM-1`), { source: 'MM', status: 'Ready for review', history: [{ t: '1', who: 'b', txt: 'Imported' }] });
  await setDoc(doc(db, `projects/${P}/docs/doc1`), { title: 'Deed' });
  await setDoc(doc(db, `projects/${P}/rdocs/r1`), { title: 'Bond' });
  await setDoc(doc(db, `projects/${P}/tasks/t1`), { title: 'Gutters', history: [{ t: '1', who: 'x', notes: 'done' }] });
  await setDoc(doc(db, `projects/${P}/private/ai`), { helperKey: 'k' });
  await setDoc(doc(db, `projects/${P}/private/admin`), { adminKey: 'a' });
  await setDoc(doc(db, `projects/${P}/assets/a1`), { element: 'Roof' });
  await setDoc(doc(db, `projects/${P}/systems/s1`), { name: 'Fire alarm', cert12A: {} });
  await setDoc(doc(db, `projects/${P}/defects/MM-2`), { source: 'MM', status: 'Ready for review', desc: 'Lintel', history: [] });
  await setDoc(doc(db, `projects/${P}/log/l1`), { email: 'x' });
  await setDoc(doc(db, `projects/${P}/contract/t1`), { kind: 'time', ref: 'NOD #4', assessment: 'Notice out of time' });
  await setDoc(doc(db, `projects/${P}/sites/s1`), { name: '3 Kings Road', dec: {} });
  const ask = { ref: 'DEC-12', title: 'Generator', options: [{ k: 'A', label: 'Order now' }, { k: 'B', label: 'Wait' }], status: 'Open', answer: null, thread: [], approvers: [] };
  for (const q of ['q1', 'q4', 'q5', 'q6', 'q7']) await setDoc(doc(db, `projects/${P}/decide/${q}`), ask);
  await setDoc(doc(db, `projects/${P}/decide/q2`), { ...ask, approvers: ['someone@client.co.nz'] });
  await setDoc(doc(db, `projects/${P}/decide/q8`), { ...ask, approvers: ['fm@client.co.nz'] });
  await setDoc(doc(db, `projects/${P}/decide/q3`), { ...ask, status: 'Approved', answer: { choice: 'A', by: 'fm@client.co.nz', at: '1' } });
  await setDoc(doc(db, `projects/${P}/decide/q9`), { ...ask, thread: [{ by: 'adm@resero.co.nz', txt: 'Context', role: 'admin' }] });
  await setDoc(doc(db, 'library/typicals'), { items: [{ t: 'A' }, { t: 'B' }] });
  await setDoc(doc(db, 'projects', 'p2'), { name: 'Other', memberUids: ['oth'], members: { oth: 'admin' } });
  const st = ctx.storage();
  await uploadBytes(ref(st, `projects/${P}/restricted/r1/bond.pdf`), new Uint8Array([1, 2, 3]));
  await uploadBytes(ref(st, `projects/${P}/docs/doc1/deed.pdf`), new Uint8Array([1]));
});
await seed();
const who = (uid, email) => env.authenticatedContext(uid, { email, email_verified: true });
const U = { fm: who('fm', 'fm@client.co.nz'), ins: who('ins', 'ins@mm.co.nz'), adm: who('adm', 'adm@resero.co.nz'), ed: who('ed', 'ed@resero.co.nz'), con: who('con', 'con@gmail.com'), mm: who('mm', 'insp@mm.co.nz'), cli: who('cli', 'pl@client.co.nz'), vm: who('vm', 'vm@client.co.nz'), lim: who('lim', 'lim@resero.co.nz'), sup: who('super', 's@resero.co.nz'), rnd: who('rnd', 'x@random.com') };
// people who created a password but never confirmed their email (the confirmation went to junk)
U.nv = env.authenticatedContext('nv', { email: 'nick@miles.co.nz', email_verified: false });
U.nv2 = env.authenticatedContext('nv2', { email: 'other@miles.co.nz', email_verified: false });
// a project member whose sign-in claims an address on the restricted list but has never confirmed it
U.nvc = env.authenticatedContext('nvc', { email: 'someone@client.co.nz', email_verified: false });
const db = u => U[u].firestore(), st = u => U[u].storage(), D = (u, p) => doc(db(u), p);
let pass = 0, fail = 0;
const t = async (name, fn) => { try { await fn(); pass++; console.log('ok    ' + name); } catch (e) { fail++; console.log('FAIL  ' + name + ' :: ' + String(e && e.message || e).split('\n')[0]); } };
const ok = p => assertSucceeds(p), no = p => assertFails(p);
const pp = s => `projects/${P}/${s}`;

// restricted documents
await t('admin reads a restricted document', () => ok(getDoc(D('adm', pp('rdocs/r1')))));
await t('contractor cannot read a restricted document', () => no(getDoc(D('con', pp('rdocs/r1')))));
await t('editor outside the allowed list cannot read a restricted document', () => no(getDoc(D('ed', pp('rdocs/r1')))));
await t('client domain on the allowed list reads a restricted document', () => ok(getDoc(D('cli', pp('rdocs/r1')))));
await t('a member claiming an allowed domain without a confirmed email cannot read a restricted document', () => no(getDoc(D('nvc', pp('rdocs/r1')))));
await t('that unconfirmed member still reads the ordinary documents', () => ok(getDoc(D('nvc', pp('docs/doc1')))));
await t('contractor cannot list restricted documents', () => no(getDocs(collection(db('con'), pp('rdocs')))));
await t('admin writes a restricted document', () => ok(setDoc(D('adm', pp('rdocs/r2')), { title: 'Insurance' })));
await t('client cannot write a restricted document', () => no(setDoc(D('cli', pp('rdocs/r3')), { title: 'x' })));
await t('contractor still reads the open library', () => ok(getDocs(collection(db('con'), pp('docs')))));
// defect history only grows
await t('contractor moves an item on and adds to its history', () => ok(updateDoc(D('con', pp('defects/D-1')), { status: 'In progress', history: arrayUnion({ t: '2', who: 'c', txt: 'In progress' }), updatedBy: 'con@gmail.com' })));
await t('contractor cannot wipe the history', () => no(updateDoc(D('con', pp('defects/D-1')), { history: [] })));
await t('editor cannot rewrite an earlier history entry', () => no(updateDoc(D('ed', pp('defects/D-1')), { history: [{ t: '1', who: 'a', txt: 'Changed' }, { t: '2', who: 'c', txt: 'In progress' }] })));
await t('an editor marks up the site map', () => ok(updateDoc(D('ed', 'projects/' + P), { siteMap: { center: [-36.93, 174.68], zoom: 18, base: 'aerial', feats: [{ id: 'f1', t: 'bins', label: 'Bin store', note: '', p: [-36.93, 174.68] }] } })));
U.rp = who('rp', 'tony@reseroproperty.co.nz'); U.rp2 = who('rp2', 'matt@reseroproperty.co.nz'); U.sup0 = who('super', 'owner@example.com');
await t('Resero Property staff keep their own time clock', () => ok(setDoc(D('rp', 'timesheets/rp'), { on: true })));
await t('and a month of their own hours', () => ok(setDoc(D('rp', 'timesheets/rp/months/2026-11'), { entries: [] })));
await t('someone outside reseroproperty.co.nz cannot use the time clock', () => no(setDoc(D('ed', 'timesheets/ed'), { on: true })));
await t('nobody else can read a time clock, not even a project admin', () => no(getDoc(D('adm', 'timesheets/rp'))));
await t('nobody else can write to a time clock', () => no(setDoc(D('rp2', 'timesheets/rp/months/2026-11'), { entries: [] })));
await t('staff cannot change who may use the time clock', () => no(setDoc(D('rp', 'settings/timeclock'), { mode: 'everyone' })));
await t('a system administrator limits the time clock to named people', () => ok(setDoc(D('sup0', 'settings/timeclock'), { mode: 'list', emails: ['tony@reseroproperty.co.nz'] })));
await t('a named person still uses it', () => ok(setDoc(D('rp', 'timesheets/rp'), { on: true })));
await t('a staff member who is not named cannot', () => no(setDoc(D('rp2', 'timesheets/rp2'), { on: true })));
// who may read the time clock list (it holds staff email addresses)
U.rpnv = env.authenticatedContext('rpnv', { email: 'new@reseroproperty.co.nz', email_verified: false });
await t('Resero Property staff read the time clock list', () => ok(getDoc(D('rp2', 'settings/timeclock'))));
await t('a system administrator reads the time clock list', () => ok(getDoc(D('sup0', 'settings/timeclock'))));
await t('a project admin from another organisation cannot read the time clock list', () => no(getDoc(D('adm', 'settings/timeclock'))));
await t('an editor reads and screens a site', async () => { await ok(getDoc(D('ed', pp('sites/s1')))); await ok(updateDoc(D('ed', pp('sites/s1')), { dec: { h: { v: 'no' } } })); });
await t('a contractor cannot read the site finder', () => no(getDoc(D('con', pp('sites/s1')))));
await t('a contractor cannot list the site finder', () => no(getDocs(collection(db('con'), pp('sites')))));
await t('a viewer and the client cannot read the site finder', async () => { await no(getDoc(D('cli', pp('sites/s1')))); await no(getDoc(D('fm', pp('sites/s1')))); });
await t('a contractor cannot write to the site finder', () => no(updateDoc(D('con', pp('sites/s1')), { name: 'x' })));
await t('a contractor cannot read the time clock list', () => no(getDoc(D('con', 'settings/timeclock'))));
await t('a stranger with a sign-in cannot read the time clock list', () => no(getDoc(D('rnd', 'settings/timeclock'))));
await t('a Resero Property address that is not confirmed cannot read the time clock list', () => no(getDoc(D('rpnv', 'settings/timeclock'))));
await t('an editor saves company details for a deed', () => ok(updateDoc(D('ed', 'projects/' + P), { directory: [{ id: 'c1', company: 'ZR', legal: 'ZR Foundation Ltd', deedWorks: 'Foundations', deedPeriod: '20' }] })));
await t('a contractor cannot change the company directory', () => no(updateDoc(D('con', 'projects/' + P), { directory: [] })));
await t('an editor cannot change other settings with the directory', () => no(updateDoc(D('ed', 'projects/' + P), { directory: [], contractor: 'X' })));
await t('a contractor cannot change the site map', () => no(updateDoc(D('con', 'projects/' + P), { siteMap: { feats: [] } })));
await t('an editor cannot change other project settings with the map', () => no(updateDoc(D('ed', 'projects/' + P), { siteMap: { feats: [] }, name: 'X' })));
await t('editor adds a comment', () => ok(updateDoc(D('ed', pp('defects/D-1')), { history: arrayUnion({ t: '3', who: 'e', txt: 'Comment' }), updatedBy: 'ed@resero.co.nz' })));
await t('editor cannot sign a change in someone else\'s name', () => no(updateDoc(D('ed', pp('defects/D-1')), { desc: 'x', updatedBy: 'adm@resero.co.nz' })));
await t('contractor disputes an item with a reason', () => ok(updateDoc(D('con', pp('defects/D-1')), { status: 'Disputed', history: arrayUnion({ t: '5', who: 'c', txt: 'Disputed: built to drawing' }), updatedBy: 'con@gmail.com' })));
await t('an editor records a transmittal', () => ok(setDoc(D('ed', pp('sent/s1')), { what: 'Missing documents', to: ['a@b.co'], by: 'ed@resero.co.nz' })));
await t('a transmittal cannot be changed', () => no(updateDoc(D('adm', pp('sent/s1')), { what: 'x' })));
await t('a contractor cannot record a transmittal', () => no(setDoc(D('con', pp('sent/s2')), { what: 'x', by: 'con@gmail.com' })));
await t('contractor cannot close an item that is not on its own list', () => no(updateDoc(D('con', pp('defects/D-1')), { status: 'Closed' })));
// shared library
await t('an editor adds one typical defect, naming their project', () => ok(updateDoc(D('ed', 'library/typicals'), { items: arrayUnion({ t: 'C' }), pid: P })));
await t('a project admin adds one too', () => ok(updateDoc(D('adm', 'library/typicals'), { items: arrayUnion({ t: 'C2' }), pid: P })));
await t('a stranger with a confirmed sign-in cannot add to the library', () => no(updateDoc(D('rnd', 'library/typicals'), { items: arrayUnion({ t: 'X' }) })));
await t('a stranger cannot add by naming a project they are not in', () => no(updateDoc(D('rnd', 'library/typicals'), { items: arrayUnion({ t: 'X' }), pid: P })));
await t('an editor cannot start a library list without naming a project', () => no(setDoc(D('ed', 'library/unnamed'), { items: [{ t: 'First' }], updated: 'now' })));
await t('an editor of one project cannot add by naming another project', () => no(updateDoc(D('ed', 'library/typicals'), { items: arrayUnion({ t: 'X' }), pid: 'p2' })));
await t('an editor cannot add by naming a project that does not exist', () => no(updateDoc(D('ed', 'library/typicals'), { items: arrayUnion({ t: 'X' }), pid: 'nope' })));
await t('a contractor cannot add to the library', () => no(updateDoc(D('con', 'library/typicals'), { items: arrayUnion({ t: 'X' }), pid: P })));
await t('a viewer cannot add to the library', () => no(updateDoc(D('cli', 'library/typicals'), { items: arrayUnion({ t: 'X' }), pid: P })));
await t('an editor starts a new library list with one item', () => ok(setDoc(D('ed', 'library/newlist'), { items: [{ t: 'First' }], updated: 'now', pid: P })));
await t('a stranger cannot start a new library list', () => no(setDoc(D('rnd', 'library/other'), { items: [{ t: 'First' }], updated: 'now' })));
await t('everyone signed in still reads the library', () => ok(getDoc(D('con', 'library/typicals'))));
await t('nobody but a system admin removes typical defects', () => no(setDoc(D('rnd', 'library/typicals'), { items: [{ t: 'A' }] })));
await t('two at once is refused', () => no(updateDoc(D('ed', 'library/typicals'), { items: arrayUnion({ t: 'D' }, { t: 'E' }), pid: P })));
await t('a user cannot delete the library', () => no(deleteDoc(D('rnd', 'library/typicals'))));
await t('a system admin can tidy the library', () => ok(setDoc(D('sup', 'library/typicals'), { items: [{ t: 'A' }] })));
// change log
await t('a member writes a log entry stamped with server time', () => ok(addDoc(collection(db('ed'), pp('log')), { uid: 'ed', email: 'ed@resero.co.nz', at: serverTimestamp(), coll: 'defects', id: 'D-1' })));
await t('a log entry in someone else\'s name is refused', () => no(addDoc(collection(db('ed'), pp('log')), { uid: 'ed', email: 'adm@resero.co.nz', at: serverTimestamp() })));
await t('a log entry with the device clock is refused', () => no(addDoc(collection(db('ed'), pp('log')), { uid: 'ed', email: 'ed@resero.co.nz', at: new Date() })));
await t('a log entry cannot be changed', () => no(updateDoc(D('adm', pp('log/l1')), { email: 'y' })));
await t('a log entry cannot be deleted', () => no(deleteDoc(D('adm', pp('log/l1')))));
await t('only admins read the log', () => no(getDoc(D('ed', pp('log/l1')))));
await t('admins read the log', () => ok(getDoc(D('adm', pp('log/l1')))));
// register limits: a person's own limit wins over the company's
await t('village manager raises a residents\' issue', () => ok(setDoc(D('vm', pp('defects/R-1')), { source: 'Residents', status: 'Open', history: [], createdBy: 'vm@client.co.nz' })));
await t('village manager cannot raise into another register', () => no(setDoc(D('vm', pp('defects/R-2')), { source: 'PC', status: 'Open', history: [] })));
await t('village manager cannot read construction defects', () => no(getDoc(D('vm', pp('defects/D-1')))));
await t('inspector reads its own register', () => ok(getDoc(D('mm', pp('defects/MM-1')))));
await t('inspector cannot read another register', () => no(getDoc(D('mm', pp('defects/D-1')))));
await t('inspector accepts an item in its register', () => ok(updateDoc(D('mm', pp('defects/MM-1')), { status: 'Closed', history: arrayUnion({ t: '2', who: 'm', txt: 'Accepted and closed.' }), updatedBy: 'insp@mm.co.nz' })));
// section limits apply to writes
await t('an editor limited to defects cannot change an element', () => no(updateDoc(D('lim', pp('assets/a1')), { element: 'x' })));
await t('a full editor changes an element', () => ok(updateDoc(D('ed', pp('assets/a1')), { element: 'Roof cladding' })));
// maintenance tasks
await t('contractor marks maintenance done', () => ok(updateDoc(D('con', pp('tasks/t1')), { lastDone: '2026-11-20', nextDue: '2027-11-20', history: arrayUnion({ t: '2', who: 'c', notes: 'done' }) })));
await t('contractor cannot wipe a task history', () => no(updateDoc(D('con', pp('tasks/t1')), { history: [] })));
// client role: report, follow up, mark maintenance done, record Form 12A
await t('client raises an issue in its own name', () => ok(setDoc(D('fm', pp('defects/R-9')), { source: 'Residents', status: 'Open', history: [], createdBy: 'fm@client.co.nz' })));
await t('client cannot raise an issue in someone else\'s name', () => no(setDoc(D('fm', pp('defects/R-8')), { source: 'Residents', status: 'Open', history: [], createdBy: 'adm@resero.co.nz' })));
await t('client closes its own issue', () => ok(updateDoc(D('fm', pp('defects/R-9')), { status: 'Closed', history: arrayUnion({ t: '2', who: 'f', txt: 'Accepted and closed.' }), updatedBy: 'fm@client.co.nz' })));
await t('client comments on another item', () => ok(updateDoc(D('fm', pp('defects/D-1')), { history: arrayUnion({ t: '9', who: 'f', txt: 'Resident says it is still leaking' }), updatedBy: 'fm@client.co.nz' })));
await t('client cannot change the status of another item', () => no(updateDoc(D('fm', pp('defects/D-1')), { status: 'Closed' })));
await t('client marks maintenance done', () => ok(updateDoc(D('fm', pp('tasks/t1')), { lastDone: '2026-12-01', nextDue: '2027-12-01', history: arrayUnion({ t: '3', who: 'f', notes: 'serviced' }) })));
await t('client records a Form 12A', () => ok(updateDoc(D('fm', pp('systems/s1')), { cert12A: { 2027: { date: '2027-11-01' } } })));
await t('client cannot rename a system', () => no(updateDoc(D('fm', pp('systems/s1')), { name: 'x' })));
await t('client uploads a service report record', () => ok(setDoc(D('fm', pp('docs/rep1')), { title: 'Lift service report' })));
await t('client cannot change an element', () => no(updateDoc(D('fm', pp('assets/a1')), { element: 'x' })));
await t('client reads the AI helper settings', () => ok(getDoc(D('fm', pp('private/ai')))));
await t('client cannot read the admin key', () => no(getDoc(D('fm', pp('private/admin')))));
await t('client cannot delete an issue', () => no(deleteDoc(D('fm', pp('defects/R-9')))));
// inspector role: raise, comment, accept, reopen within its registers
await t('inspector accepts an item in its register', () => ok(updateDoc(D('ins', pp('defects/MM-2')), { status: 'Closed', history: arrayUnion({ t: '2', who: 'i', txt: 'Accepted and closed.' }), updatedBy: 'ins@mm.co.nz' })));
await t('inspector cannot rewrite the description of an item it did not raise', () => no(updateDoc(D('ins', pp('defects/MM-2')), { desc: 'changed' })));
await t('inspector cannot touch another register', () => no(updateDoc(D('ins', pp('defects/D-1')), { status: 'Closed' })));
await t('inspector raises an item in its register', () => ok(setDoc(D('ins', pp('defects/MM-3')), { source: 'MM', status: 'Open', history: [], createdBy: 'ins@mm.co.nz' })));
// joining with the key from the invitation link, without a confirmed email
await env.withSecurityRulesDisabled(async ctx => { await setDoc(doc(ctx.firestore(), 'invites/p1_nick@miles.co.nz'), { pid: 'p1', email: 'nick@miles.co.nz', role: 'contractor', key: 'abcdefghjkmnpqrstuvw' }); });
const joinAs = (u, uid, email, key, role) => updateDoc(D(u, 'projects/p1'), { [`members.${uid}`]: role, memberUids: arrayUnion(uid), [`memberInfo.${uid}`]: { name: 'N', email, inviteKey: key } });
await t('an unconfirmed person cannot join with a wrong key', () => no(joinAs('nv', 'nv', 'nick@miles.co.nz', 'wrongwrongwrongwrong', 'contractor')));
await t('an unconfirmed person cannot take a higher role than invited', () => no(joinAs('nv', 'nv', 'nick@miles.co.nz', 'abcdefghjkmnpqrstuvw', 'admin')));
await t('someone else cannot use another person\'s link', () => no(joinAs('nv2', 'nv2', 'other@miles.co.nz', 'abcdefghjkmnpqrstuvw', 'contractor')));
await t('an unconfirmed person joins with the key from their invitation link', () => ok(joinAs('nv', 'nv', 'nick@miles.co.nz', 'abcdefghjkmnpqrstuvw', 'contractor')));
await t('after joining they can clear their invitation', () => ok(deleteDoc(D('nv', 'invites/p1_nick@miles.co.nz'))));
await t('an invitation without a key still needs a confirmed email', async () => { await env.withSecurityRulesDisabled(async ctx => { await setDoc(doc(ctx.firestore(), 'invites/p1_other@miles.co.nz'), { pid: 'p1', email: 'other@miles.co.nz', role: 'viewer' }); }); return no(joinAs('nv2', 'nv2', 'other@miles.co.nz', '', 'viewer')); });
// helper keys
await t('contractor reads the AI helper settings', () => ok(getDoc(D('con', pp('private/ai')))));
await t('contractor cannot read the admin key', () => no(getDoc(D('con', pp('private/admin')))));
await t('editor cannot read the admin key', () => no(getDoc(D('ed', pp('private/admin')))));
await t('admin reads the admin key', () => ok(getDoc(D('adm', pp('private/admin')))));
// storage
await t('admin opens a restricted file', () => ok(getBytes(ref(st('adm'), pp('restricted/r1/bond.pdf')))));
await t('contractor cannot open a restricted file', () => no(getBytes(ref(st('con'), pp('restricted/r1/bond.pdf')))));
await t('client domain opens a restricted file', () => ok(getBytes(ref(st('cli'), pp('restricted/r1/bond.pdf')))));
await t('a member claiming an allowed domain without a confirmed email cannot open a restricted file', () => no(getBytes(ref(st('nvc'), pp('restricted/r1/bond.pdf')))));
await t('that unconfirmed member still opens an ordinary document file', () => ok(getBytes(ref(st('nvc'), pp('docs/doc1/deed.pdf')))));
await t('contractor opens an ordinary document file', () => ok(getBytes(ref(st('con'), pp('docs/doc1/deed.pdf')))));
await t('a stranger cannot open a document file', () => no(getBytes(ref(st('rnd'), pp('docs/doc1/deed.pdf')))));
await t('client uploads a defect photo', () => ok(uploadBytes(ref(st('fm'), pp('photos/R-9/p1.jpg')), new Uint8Array([1]), { contentType: 'image/jpeg' })));
await t('client uploads a service report', () => ok(uploadBytes(ref(st('fm'), pp('docs/rep1/report.pdf')), new Uint8Array([1]), { contentType: 'application/pdf' })));
await t('contractor cannot replace a plan image', () => no(uploadBytes(ref(st('con'), pp('plans/pl1.jpg')), new Uint8Array([1]), { contentType: 'image/jpeg' })));
await t('admin uploads a plan image', () => ok(uploadBytes(ref(st('adm'), pp('plans/pl1.jpg')), new Uint8Array([1]), { contentType: 'image/jpeg' })));
await t('editor cannot upload into the restricted folder', () => no(uploadBytes(ref(st('ed'), pp('restricted/r9/x.pdf')), new Uint8Array([1]))));

// PCG reports: Resero Property staff only (confirmed address), whatever their project role
U.res = who('res', 'someone@reseroproperty.co.nz');
U.resnv = env.authenticatedContext('resnv', { email: 'other@reseroproperty.co.nz', email_verified: false });
await t('Resero staff save a PCG data file', () => ok(uploadBytes(ref(st('res'), 'pcg/p1/No.12 - data.json'), new Uint8Array([1]), { contentType: 'application/json' })));
await t('Resero staff open a PCG data file', () => ok(getBytes(ref(st('res'), 'pcg/p1/No.12 - data.json'))));
await t('an unconfirmed Resero address cannot open a PCG data file', () => no(getBytes(ref(st('resnv'), 'pcg/p1/No.12 - data.json'))));
await t('a project admin from another domain cannot open a PCG data file', () => no(getBytes(ref(st('adm'), 'pcg/p1/No.12 - data.json'))));
await t('a contractor cannot open a PCG data file', () => no(getBytes(ref(st('con'), 'pcg/p1/No.12 - data.json'))));
await t('the client cannot save a PCG data file', () => no(uploadBytes(ref(st('fm'), 'pcg/p1/x.json'), new Uint8Array([1]), { contentType: 'application/json' })));
await t('a stranger cannot open the report tool', () => no(getBytes(ref(st('rnd'), 'pcg/_tool/PCG Report Builder.html'))));

// the contract administrator's section: admins only
await t('admin reads a contract item', () => ok(getDoc(D('adm', pp('contract/t1')))));
await t('admin writes a contract item', () => ok(setDoc(D('adm', pp('contract/t2')), { kind: 'decision', text: 'Carpet' })));
await t('admin lists the contract section', () => ok(getDocs(collection(db('adm'), pp('contract')))));
await t('contractor cannot read a contract item', () => no(getDoc(D('con', pp('contract/t1')))));
await t('contractor cannot list the contract section', () => no(getDocs(collection(db('con'), pp('contract')))));
await t('contractor cannot write a contract item', () => no(setDoc(D('con', pp('contract/t3')), { kind: 'time' })));
await t('editor cannot read a contract item', () => no(getDoc(D('ed', pp('contract/t1')))));
await t('editor cannot write a contract item', () => no(updateDoc(D('ed', pp('contract/t1')), { assessment: 'x' })));
await t('inspector cannot read a contract item', () => no(getDoc(D('ins', pp('contract/t1')))));
await t('client cannot read a contract item', () => no(getDoc(D('fm', pp('contract/t1')))));
await t('viewer cannot read a contract item', () => no(getDoc(D('cli', pp('contract/t1')))));

// the client decision page
const yes = (by, k = 'A') => ({ answer: { choice: k, label: '', note: '', by, name: 'F', at: '2026-12-18T10:00:00Z' }, status: k === 'decline' ? 'Declined' : 'Approved', updated: 'x', updatedBy: by });
await t('the client reads a decision request', () => ok(getDoc(D('fm', pp('decide/q1')))));
await t('the client lists the decision requests', () => ok(getDocs(collection(db('fm'), pp('decide')))));
await t('a contractor cannot read the decision page', () => no(getDoc(D('con', pp('decide/q1')))));
await t('an editor cannot read the decision page', () => no(getDoc(D('ed', pp('decide/q1')))));
await t('a viewer cannot read the decision page', () => no(getDoc(D('cli', pp('decide/q1')))));
await t('the client cannot publish a request', () => no(setDoc(D('fm', pp('decide/qx')), { title: 'x', status: 'Open' })));
await t('an admin publishes a request', () => ok(setDoc(D('adm', pp('decide/qa')), { title: 'Paint', status: 'Open', answer: null, thread: [] })));
await t('the client approves an option in their own name', () => ok(updateDoc(D('fm', pp('decide/q1')), yes('fm@client.co.nz'))));
await t('the client cannot answer again', () => no(updateDoc(D('fm', pp('decide/q3')), yes('fm@client.co.nz', 'B'))));
await t('the client cannot answer in someone else\'s name', () => no(updateDoc(D('fm', pp('decide/q4')), yes('boss@client.co.nz'))));
await t('the client cannot change the request', () => no(updateDoc(D('fm', pp('decide/q4')), { title: 'Something else', updatedBy: 'fm@client.co.nz' })));
await t('the client cannot approve with a decline status', () => no(updateDoc(D('fm', pp('decide/q4')), { ...yes('fm@client.co.nz'), status: 'Declined' })));
await t('the client cannot withdraw a request', () => no(updateDoc(D('fm', pp('decide/q4')), { status: 'Withdrawn', updatedBy: 'fm@client.co.nz' })));
await t('the client declines with a reason', () => ok(updateDoc(D('fm', pp('decide/q5')), { ...yes('fm@client.co.nz', 'decline'), answer: { ...yes('fm@client.co.nz', 'decline').answer, note: 'Too dear' } })));
await t('only the named approver can answer', () => no(updateDoc(D('fm', pp('decide/q2')), yes('fm@client.co.nz'))));
await t('a named approver must have confirmed their email', () => no(updateDoc(D('nvc', pp('decide/q2')), yes('someone@client.co.nz'))));
await t('a named approver with a confirmed email answers', () => ok(updateDoc(D('fm', pp('decide/q8')), yes('fm@client.co.nz'))));
await t('the client asks a question', () => ok(updateDoc(D('fm', pp('decide/q6')), { thread: [{ by: 'fm@client.co.nz', txt: 'When is it needed?', role: 'client', at: '1' }], updated: 'x', updatedBy: 'fm@client.co.nz' })));
await t('the client adds to a thread without touching what is there', () => ok(updateDoc(D('fm', pp('decide/q9')), { thread: [{ by: 'adm@resero.co.nz', txt: 'Context', role: 'admin' }, { by: 'fm@client.co.nz', txt: 'Thanks', role: 'client' }], updatedBy: 'fm@client.co.nz' })));
await t('the client cannot rewrite the thread', () => no(updateDoc(D('fm', pp('decide/q9')), { thread: [{ by: 'fm@client.co.nz', txt: 'Mine only', role: 'client' }], updatedBy: 'fm@client.co.nz' })));
await t('the client cannot post in someone else\'s name', () => no(updateDoc(D('fm', pp('decide/q7')), { thread: [{ by: 'adm@resero.co.nz', txt: 'Approved', role: 'admin' }], updatedBy: 'fm@client.co.nz' })));
await t('the client cannot ask on an answered request', () => no(updateDoc(D('fm', pp('decide/q3')), { thread: [{ by: 'fm@client.co.nz', txt: 'Hmm', role: 'client' }], updatedBy: 'fm@client.co.nz' })));
await t('the client cannot delete a request', () => no(deleteDoc(D('fm', pp('decide/q7')))));
await t('an admin records the answer', () => ok(updateDoc(D('adm', pp('decide/q3')), { recorded: '2026-12-18', updatedBy: 'adm@resero.co.nz' })));
await t('a contractor cannot answer', () => no(updateDoc(D('con', pp('decide/q7')), yes('con@gmail.com'))));

await env.cleanup();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
